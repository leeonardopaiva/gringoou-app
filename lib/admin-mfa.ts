import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

/**
 * Segunda etapa de segurança do painel de administração: um código por SMS enviado ao telefone já
 * confirmado do administrador. Depois de aprovado, o servidor grava um cookie assinado (12 h) e só
 * então as rotas /api/admin respondem (ver requireAdminSession).
 *
 * Fica DESLIGADO por padrão. Para ligar: ADMIN_MFA_REQUIRED="true" na Vercel. Para desligar em caso de
 * emergência (ex.: administrador sem telefone), basta remover a variável e publicar de novo.
 */
export const ADMIN_MFA_COOKIE = 'gringoou_admin_mfa';
export const ADMIN_MFA_TTL_SECONDS = 12 * 60 * 60;

export const isAdminMfaRequired = () => process.env.ADMIN_MFA_REQUIRED === 'true';

const sign = (encoded: string) => {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET is required to sign the admin MFA token.');
  return createHmac('sha256', secret).update(`admin-mfa:${encoded}`).digest('base64url');
};

export const createAdminMfaToken = (userId: string) => {
  const encoded = Buffer.from(JSON.stringify({ u: userId, exp: Date.now() + ADMIN_MFA_TTL_SECONDS * 1000 }), 'utf8').toString('base64url');
  return `${encoded}.${sign(encoded)}`;
};

export const verifyAdminMfaToken = (token: string | null | undefined, userId: string) => {
  if (!token) return false;
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return false;

  const expected = Buffer.from(sign(encoded));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as { u?: string; exp?: number };
    return payload.u === userId && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
};

/** true se a segunda etapa não é exigida ou se este administrador já a concluiu nesta sessão. */
export const hasAdminMfa = async (userId: string) => {
  if (!isAdminMfaRequired()) return true;
  const store = await cookies();
  return verifyAdminMfaToken(store.get(ADMIN_MFA_COOKIE)?.value, userId);
};

export const maskPhone = (phone: string) => (phone.length > 4 ? `${phone.slice(0, 3)}••••${phone.slice(-2)}` : '••••');
