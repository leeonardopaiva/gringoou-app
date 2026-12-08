import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

// Captcha simples (soma de dois números) sem serviço externo. O token é assinado no servidor e carrega só a
// validade e a assinatura da resposta; a resposta certa nunca sai do servidor.
const TTL_MS = 10 * 60 * 1000;

/**
 * Segredo de assinatura. Em produção (VERCEL_ENV=production) só vale o NEXTAUTH_SECRET: se faltar, devolve null
 * e quem chama deve falhar fechado. O segredo fixo abaixo existe apenas para desenvolvimento e testes locais.
 */
export const getContactCaptchaSecret = (): string | null => {
  const secret = process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  return process.env.VERCEL_ENV === 'production' ? null : 'dev-only-contact-captcha';
};

const sign = (secret: string, expiresAt: number, answer: number) =>
  createHmac('sha256', secret).update(`${expiresAt}:${answer}`).digest('hex');

/** Nova pergunta; null quando não há segredo seguro (produção sem NEXTAUTH_SECRET). */
export function createContactCaptcha() {
  const secret = getContactCaptchaSecret();
  if (!secret) return null;
  const a = randomInt(2, 10);
  const b = randomInt(2, 10);
  const expiresAt = Date.now() + TTL_MS;
  return { question: `${a} + ${b}`, token: `${expiresAt}.${sign(secret, expiresAt, a + b)}` };
}

export function verifyContactCaptcha(token: string, answer: string) {
  const secret = getContactCaptchaSecret();
  if (!secret) return false;
  const [expiresRaw, signature] = token.split('.');
  const expiresAt = Number(expiresRaw);
  const value = Number(answer.trim());
  if (!signature || !Number.isFinite(expiresAt) || expiresAt < Date.now() || !Number.isInteger(value)) return false;
  const expected = Buffer.from(sign(secret, expiresAt, value));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
