import { NextResponse } from 'next/server';
import { isBreakerOpen } from '@/lib/breakers';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { contactSchema } from '@/lib/contact';
import { notifyContactSubmission, resolveContactRecipient } from '@/lib/contact-notify';
import { recordFormSubmission } from '@/lib/form-submission';
import { createContactCaptcha, getContactCaptchaSecret, verifyContactCaptcha } from '@/lib/contact-captcha';

export const runtime = 'nodejs';

const FRIENDLY_UNAVAILABLE = 'Não foi possível enviar agora. Tente novamente mais tarde.';

const unavailable = (reason: string) => {
  console.error(`[contact] indisponível: ${reason}`);
  return NextResponse.json({ error: FRIENDLY_UNAVAILABLE }, { status: 503 });
};

/** Nova pergunta do captcha (soma simples) para o modal. */
export async function GET(request: Request) {
  const rateLimit = await consumeRateLimit({
    scope: 'contact:captcha',
    key: getRateLimitKey(request),
    max: 30,
    windowMs: 60 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
      { status: 429, headers: { ...buildRateLimitHeaders(rateLimit), 'Cache-Control': 'no-store' } },
    );
  }

  const captcha = createContactCaptcha();
  if (!captcha) return unavailable('NEXTAUTH_SECRET ausente em produção (captcha)');
  return NextResponse.json(captcha, { headers: { 'Cache-Control': 'no-store' } });
}

/** Fale conosco da landing: encaminha a mensagem para o e-mail de contato (a resposta vai direto para quem escreveu). */
export async function POST(request: Request) {
  // Disjuntor "Fale conosco": pausado NÃO descarta a mensagem. Ela continua sendo gravada e só o aviso por
  // e-mail é suprimido (notifyStatus SKIPPED); a equipe lê tudo na caixa de entrada do painel.
  const paused = await isBreakerOpen('form.contact');

  const rateLimit = await consumeRateLimit({
    scope: 'contact:create',
    key: getRateLimitKey(request),
    max: 5,
    windowMs: 60 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  // Falha fechada: sem segredo seguro (produção) ou sem destinatário válido, não aceita nem processa a mensagem.
  if (!getContactCaptchaSecret()) return unavailable('NEXTAUTH_SECRET ausente em produção (captcha)');
  const recipient = resolveContactRecipient();
  if (!recipient) return unavailable('CONTACT_EMAIL vazio ou inválido');

  const body = await request.json().catch(() => null);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  }

  // Robô preencheu o campo escondido: responde sucesso sem enviar nada.
  if (parsed.data.website) return NextResponse.json({ ok: true });

  if (!verifyContactCaptcha(parsed.data.captchaToken, parsed.data.captchaAnswer)) {
    return NextResponse.json({ error: 'Resposta incorreta. Tente a nova soma.', captcha: 'retry' }, { status: 400 });
  }

  const { name, email, message } = parsed.data;

  // 1) GRAVAR antes de qualquer e-mail. Se não gravar, a pessoa recebe erro claro e nunca sucesso.
  let submissionId: string;
  try {
    const saved = await recordFormSubmission({
      formKey: 'contact',
      source: 'contact_page',
      email,
      payload: { name, message },
      request,
      notifyStatus: paused ? 'SKIPPED' : 'PENDING',
    });
    submissionId = saved.id;
  } catch (error) {
    console.error('[contact] falha ao gravar a mensagem', error);
    return NextResponse.json({ error: 'Não foi possível registrar sua mensagem agora. Tente novamente em instantes.' }, { status: 500 });
  }

  // 2) Avisar a equipe (melhor esforço). Falha no e-mail não perde nada: fica FAILED e com "Reenviar" no painel.
  if (!paused) await notifyContactSubmission(submissionId);

  return NextResponse.json({ ok: true, saved: true });
}
