import { NextResponse } from 'next/server';
import { sendTransactionalEmail } from '@/lib/email-auth';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { CONTACT_EMAIL, contactSchema } from '@/lib/contact';
import { createContactCaptcha, getContactCaptchaSecret, verifyContactCaptcha } from '@/lib/contact-captcha';

export const runtime = 'nodejs';

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const FRIENDLY_UNAVAILABLE = 'Não foi possível enviar agora. Tente novamente mais tarde.';

/** Destinatário: CONTACT_EMAIL, se definida, senão o endereço padrão. Definida mas vazia/inválida = configuração errada. */
const resolveRecipient = () => {
  const configured = process.env.CONTACT_EMAIL;
  const recipient = (configured === undefined ? CONTACT_EMAIL : configured).trim();
  return /^\S+@\S+\.\S+$/.test(recipient) ? recipient : null;
};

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
  const recipient = resolveRecipient();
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
  try {
    await sendTransactionalEmail({
      to: recipient,
      subject: `Fale conosco: ${name.replace(/[\r\n]+/g, ' ').slice(0, 60)}`,
      text: `Nome: ${name}\nE-mail: ${email}\n\n${message}`,
      html: `<p><strong>Nome:</strong> ${escapeHtml(name)}<br><strong>E-mail:</strong> ${escapeHtml(email)}</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`,
      devLabel: 'Fale conosco',
      replyTo: email,
    });
  } catch (error) {
    console.error('[contact] falha ao enviar', error);
    return NextResponse.json({ error: 'Não foi possível enviar agora. Tente novamente.' }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
