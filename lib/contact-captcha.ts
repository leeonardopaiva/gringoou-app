import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

// Captcha simples (soma de dois números) sem serviço externo. O token é assinado no servidor e carrega só a
// validade e a assinatura da resposta; a resposta certa nunca sai do servidor.
const TTL_MS = 10 * 60 * 1000;

const sign = (expiresAt: number, answer: number) =>
  createHmac('sha256', process.env.NEXTAUTH_SECRET || 'dev-only-contact-captcha')
    .update(`${expiresAt}:${answer}`)
    .digest('hex');

export function createContactCaptcha() {
  const a = randomInt(2, 10);
  const b = randomInt(2, 10);
  const expiresAt = Date.now() + TTL_MS;
  return { question: `${a} + ${b}`, token: `${expiresAt}.${sign(expiresAt, a + b)}` };
}

export function verifyContactCaptcha(token: string, answer: string) {
  const [expiresRaw, signature] = token.split('.');
  const expiresAt = Number(expiresRaw);
  const value = Number(answer.trim());
  if (!signature || !Number.isFinite(expiresAt) || expiresAt < Date.now() || !Number.isInteger(value)) return false;
  const expected = Buffer.from(sign(expiresAt, value));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
