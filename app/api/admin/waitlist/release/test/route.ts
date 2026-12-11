import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { checkBreaker } from '@/lib/breakers';
import { isDevAuthEnabled } from '@/lib/dev-magic-links';
import { isEmailServerConfigured, sendTransactionalEmail } from '@/lib/email-auth';
import { consumeRateLimit } from '@/lib/rate-limit';
import { getEmailModel } from '@/lib/email-model';
import { hashReleaseMessage, renderReleaseSample } from '@/lib/release-email';
import { getReleaseProofSecret, issueReleaseProof } from '@/lib/release-proof';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

const TEST_NOTICE_TEXT = 'E-MAIL DE TESTE enviado pelo painel do Gringoou. Nome, link e validade são de exemplo e não funcionam.\n\n';
const TEST_NOTICE_HTML =
  '<div style="background:#fff7ed;color:#9a3412;padding:10px 16px;font:13px/1.4 Arial,sans-serif;text-align:center;">E-mail de teste enviado pelo painel do Gringoou. Nome, link e validade são de exemplo e não funcionam.</div>';

/** Prévia do e-mail de liberação (dados de exemplo) e o estado do envio. Mesmo controle de acesso de quem libera. */
export async function GET() {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const message = renderReleaseSample(await getEmailModel());
  const breaker = await checkBreaker('email.access-granted', { fresh: true });
  return NextResponse.json({
    breaker: { open: breaker.open, reason: breaker.record?.reason ?? null, unreadable: breaker.unreadable },
    subject: message.subject,
    text: message.text,
    html: message.html,
    templateHash: hashReleaseMessage(message),
    adminEmail: session.user.email ?? '',
    delivery: isEmailServerConfigured ? 'smtp' : isDevAuthEnabled ? 'console' : 'unavailable',
  });
}

const testSchema = z.object({
  to: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((value) => !/[\r\n]/.test(value), 'Digite um e-mail válido.')
    .pipe(z.string().email('Digite um e-mail válido.')),
});

/**
 * Envia o e-mail de liberação, com dados de exemplo, para UM endereço de teste. Não muda nenhum usuário nem cria
 * convite. Só um envio realmente feito (SMTP) gera o comprovante exigido pela liberação.
 */
export async function POST(request: Request) {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const secret = getReleaseProofSecret();
  if (!secret) {
    return NextResponse.json({ error: 'Teste indisponível: falta o segredo de assinatura neste ambiente.' }, { status: 503 });
  }

  const parsed = testSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  }

  const limit = await consumeRateLimit({
    scope: 'admin:waitlist-release-test',
    key: `admin:${session.user.id}`,
    max: 20,
    windowMs: 60 * 60 * 1000,
  });
  if (!limit.allowed) return NextResponse.json({ error: 'Muitos testes. Tente novamente mais tarde.' }, { status: 429 });

  const actor = { id: session.user.id, role: session.user.role };
  const message = renderReleaseSample(await getEmailModel());
  const subject = `[TESTE] ${message.subject}`;
  const html = /<body[^>]*>/i.test(message.html) ? message.html.replace(/<body[^>]*>/i, (tag) => `${tag}${TEST_NOTICE_HTML}`) : `${TEST_NOTICE_HTML}${message.html}`;
  const payload = { to: parsed.data.to, subject, text: `${TEST_NOTICE_TEXT}${message.text}`, html, devLabel: 'Teste da liberação de acesso' };

  // Sem SMTP real nada sai de verdade: sem comprovante, e a tela não libera a confirmação.
  if (!isEmailServerConfigured) {
    if (isDevAuthEnabled) await sendTransactionalEmail(payload).catch(() => undefined); // só escreve no log do servidor
    const mode = isDevAuthEnabled ? 'console' : 'unavailable';
    logAdminAction({ actor, action: 'waitlist.release.test', targetType: 'email_template', meta: { sent: false, mode } });
    return NextResponse.json({
      sent: false,
      mode,
      message: isDevAuthEnabled
        ? 'Modo de desenvolvimento: nada foi enviado de verdade (a mensagem só aparece no log do servidor).'
        : 'O envio de e-mail não está configurado neste ambiente (SMTP). Nada foi enviado.',
    });
  }

  try {
    await sendTransactionalEmail(payload);
  } catch (error) {
    console.error('[waitlist-release-test] falha no envio', error instanceof Error ? error.message : 'unknown');
    logAdminAction({ actor, action: 'waitlist.release.test', targetType: 'email_template', meta: { sent: false, mode: 'smtp', failed: true } });
    return NextResponse.json({ error: 'Não foi possível enviar o teste. Confira o SMTP e o remetente.' }, { status: 502 });
  }

  const templateHash = hashReleaseMessage(message);
  logAdminAction({ actor, action: 'waitlist.release.test', targetType: 'email_template', meta: { sent: true, mode: 'smtp' } });
  return NextResponse.json({
    sent: true,
    mode: 'smtp',
    to: parsed.data.to,
    at: new Date().toISOString(),
    templateHash,
    proof: issueReleaseProof({ secret, adminId: session.user.id, templateHash }),
  });
}
