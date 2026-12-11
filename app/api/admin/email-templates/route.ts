import { NextResponse } from 'next/server';
import { z } from 'zod';
import { emailFrom, isEmailServerConfigured, isInvalidEmailSender, sendTransactionalEmail } from '@/lib/email-auth';
import { isDevAuthEnabled } from '@/lib/dev-magic-links';
import { getEmailModel } from '@/lib/email-model';
import { EMAIL_TEMPLATES, EMAIL_TEMPLATE_GROUP_LABEL, findEmailTemplate } from '@/lib/email-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';

/** Como os e-mails saem neste ambiente (sem expor senhas nem hosts). */
const deliveryStatus = () => {
  if (isEmailServerConfigured) {
    return { mode: 'smtp' as const, sender: emailFrom, senderValid: !isInvalidEmailSender(emailFrom) };
  }
  return { mode: isDevAuthEnabled ? ('console' as const) : ('unavailable' as const), sender: emailFrom, senderValid: false };
};

/** Lista os e-mails do sistema com a prévia pronta (assunto, HTML e texto) e o estado do envio. Só administrador raiz. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;

  const model = await getEmailModel();
  return NextResponse.json({
    delivery: deliveryStatus(),
    groups: EMAIL_TEMPLATE_GROUP_LABEL,
    model,
    templates: EMAIL_TEMPLATES.map(({ render, ...meta }) => ({ ...meta, ...render(model) })),
  });
}

const sendSchema = z.object({
  id: z.string().trim().min(1).max(60),
  to: z.string().trim().toLowerCase().email('Digite um e-mail válido.').max(254),
});

const TEST_NOTICE_TEXT = 'E-MAIL DE TESTE enviado pelo painel do Gringoou. Links e códigos de exemplo não funcionam.\n\n';
const TEST_NOTICE_HTML =
  '<div style="background:#fff7ed;color:#9a3412;padding:10px 16px;font:13px/1.4 Arial,sans-serif;text-align:center;">E-mail de teste enviado pelo painel do Gringoou. Links e códigos de exemplo não funcionam.</div>';

/** Envia o e-mail escolhido, com dados de exemplo, para o endereço informado. Só administrador raiz. */
export async function POST(request: Request) {
  const { session, response } = await requireRootSession();
  if (response) return response;

  const parsed = sendSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  }

  const template = findEmailTemplate(parsed.data.id);
  if (!template) return NextResponse.json({ error: 'Modelo de e-mail não encontrado.' }, { status: 404 });

  const delivery = deliveryStatus();
  if (delivery.mode === 'unavailable') {
    return NextResponse.json({ error: 'O envio de e-mail não está configurado neste ambiente (SMTP).' }, { status: 503 });
  }

  const limit = await consumeRateLimit({
    scope: 'admin:email-template-test',
    key: `admin:${session?.user?.id ?? 'unknown'}`,
    max: 20,
    windowMs: 60 * 60 * 1000,
  });
  if (!limit.allowed) return NextResponse.json({ error: 'Muitos testes. Tente novamente mais tarde.' }, { status: 429 });

  const message = template.render(await getEmailModel());
  const html = /<body[^>]*>/i.test(message.html)
    ? message.html.replace(/<body[^>]*>/i, (tag) => `${tag}${TEST_NOTICE_HTML}`)
    : `${TEST_NOTICE_HTML}${message.html}`;

  try {
    await sendTransactionalEmail({
      to: parsed.data.to,
      subject: `[TESTE] ${message.subject}`,
      text: `${TEST_NOTICE_TEXT}${message.text}`,
      html,
      devLabel: `Teste do painel: ${template.name}`,
    });
  } catch (error) {
    console.error('[admin/email-templates] falha no envio de teste', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ error: 'Não foi possível enviar o e-mail de teste. Confira o SMTP e o remetente.' }, { status: 502 });
  }

  return NextResponse.json({ ok: true, mode: delivery.mode, to: parsed.data.to });
}
