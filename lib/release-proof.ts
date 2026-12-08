import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Comprovante de que o e-mail de "acesso liberado" foi testado de verdade antes do disparo em lote.
 * Assinado por HMAC (sem banco), amarrado ao administrador e ao conteúdo do e-mail (hash), válido por 30 minutos.
 * Sem dependências do app: o segredo e o hash entram como parâmetros, o que permite testar tudo isoladamente.
 */

export const RELEASE_PROOF_TTL_MS = 30 * 60 * 1000;

/** Segredo de assinatura: só o NEXTAUTH_SECRET vale em produção (sem ele, null e quem chama falha fechada). */
export const getReleaseProofSecret = (): string | null => {
  const secret = process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  const production = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  return production ? null : 'dev-only-release-proof';
};

const sign = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('base64url');

export const issueReleaseProof = ({ secret, adminId, templateHash, now = Date.now() }: { secret: string; adminId: string; templateHash: string; now?: number }) => {
  const body = Buffer.from(JSON.stringify({ a: adminId, h: templateHash, e: now + RELEASE_PROOF_TTL_MS })).toString('base64url');
  return `${body}.${sign(secret, body)}`;
};

export type ReleaseProofCheck = { ok: true } | { ok: false; status: 403 | 503; error: string };

const DENIED = 'Comprovante de teste inválido. Envie um novo teste do e-mail.';

export const checkReleaseProof = ({ proof, secret, adminId, templateHash, now = Date.now() }: { proof?: string | null; secret: string | null; adminId: string; templateHash: string; now?: number }): ReleaseProofCheck => {
  if (!secret) return { ok: false, status: 503, error: 'Liberação indisponível: falta o segredo de assinatura neste ambiente.' };
  if (!proof) return { ok: false, status: 403, error: 'Envie um e-mail de teste e confirme antes de liberar o acesso.' };

  const [body, signature, ...extra] = proof.split('.');
  if (!body || !signature || extra.length > 0) return { ok: false, status: 403, error: DENIED };
  const expected = Buffer.from(sign(secret, body));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return { ok: false, status: 403, error: DENIED };

  let payload: { a?: unknown; h?: unknown; e?: unknown };
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, status: 403, error: DENIED };
  }
  if (payload.a !== adminId) return { ok: false, status: 403, error: DENIED };
  if (typeof payload.e !== 'number' || payload.e <= now) return { ok: false, status: 403, error: 'O comprovante do teste expirou (30 minutos). Envie um novo teste do e-mail.' };
  if (payload.h !== templateHash) return { ok: false, status: 403, error: 'O e-mail mudou desde o teste. Envie um novo teste.' };
  return { ok: true };
};
