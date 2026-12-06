import { NextResponse } from 'next/server';
import { z } from 'zod';
import { PurgeBlockedError } from '@/lib/ads/checkout-closing';
import { MANIFEST_KEYS, PURGE_ERRORS } from '@/lib/user-purge';

/** Lista do que a prévia mostrou, devolvida pela tela na hora de excluir. */
export const purgeManifestSchema = z.object(
  Object.fromEntries(MANIFEST_KEYS.map((key) => [key, z.array(z.string().cuid()).max(5000)])) as Record<(typeof MANIFEST_KEYS)[number], z.ZodArray<z.ZodString>>,
);

/** Transforma uma recusa conhecida da exclusão em resposta da rota. Devolve null quando o erro é outro. */
export function purgeErrorResponse(error: unknown, extra: Record<string, { message: string; status: number }> = {}) {
  if (!(error instanceof Error)) return null;
  const mapped = { ...PURGE_ERRORS, ...extra }[error.message];
  if (!mapped) return null;
  const references = error instanceof PurgeBlockedError ? error.references : [];
  return NextResponse.json({ error: mapped.message, references }, { status: mapped.status });
}
