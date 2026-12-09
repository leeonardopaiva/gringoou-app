import 'server-only';

import { createHmac } from 'node:crypto';
import type { FormNotifyStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { FormKey } from '@/lib/form-submission-shared';

/**
 * Registro durável e append-only dos formulários públicos.
 *
 * Regra: validar, GRAVAR (aqui), depois avisar por e-mail (melhor esforço). Se a gravação falhar, quem chama
 * devolve erro claro e nunca sucesso. Nada é apagado por aqui; só se acrescentam linhas.
 * Guardamos o mínimo: payload só com os campos permitidos pelo formulário, IP apenas como HMAC (nunca o IP puro),
 * user agent e referrer truncados, sem query string no referrer.
 */

const MAX_STRING = 2000;
const MAX_PAYLOAD_BYTES = 8000;
const MAX_UA = 200;
const MAX_REFERRER = 200;
const MAX_UTM_VALUE = 80;

export type SubmissionPayload = Record<string, string | number | boolean | null | undefined>;

type Db = Prisma.TransactionClient | typeof prisma;

const ipSalt = () => process.env.NEXTAUTH_SECRET || 'gringoou-local-form-salt';

export const hashIp = (ip: string | null | undefined) => {
  const value = (ip ?? '').trim();
  if (!value || value === 'unknown') return null;
  return createHmac('sha256', ipSalt()).update(value).digest('hex').slice(0, 32);
};

const firstIp = (request: Request) => {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded ? (forwarded.split(',')[0]?.trim() ?? null) : request.headers.get('x-real-ip');
};

/** Só strings/números/booleanos, textos limitados e tamanho total limitado (corta o campo mais longo até caber). */
export const clampPayload = (payload: SubmissionPayload) => {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    clean[key.slice(0, 40)] = typeof value === 'string' ? value.slice(0, MAX_STRING) : value;
  }
  while (Buffer.byteLength(JSON.stringify(clean)) > MAX_PAYLOAD_BYTES) {
    const longest = Object.entries(clean)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .sort((a, b) => b[1].length - a[1].length)[0];
    if (!longest || longest[1].length <= 100) break;
    clean[longest[0]] = longest[1].slice(0, Math.floor(longest[1].length / 2));
  }
  return clean;
};

/** Origem da página e campanha, a partir do cabeçalho Referer (sem guardar a query inteira). */
const readReferrer = (request: Request) => {
  const raw = request.headers.get('referer');
  if (!raw) return { referrer: null as string | null, utm: null as Record<string, string> | null };
  try {
    const url = new URL(raw);
    const utm: Record<string, string> = {};
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
      const value = url.searchParams.get(key);
      if (value) utm[key] = value.slice(0, MAX_UTM_VALUE);
    }
    return { referrer: `${url.origin}${url.pathname}`.slice(0, MAX_REFERRER), utm: Object.keys(utm).length ? utm : null };
  } catch {
    return { referrer: null, utm: null };
  }
};

const readLocale = (request: Request) => {
  const first = (request.headers.get('accept-language') ?? '').split(',')[0]?.trim() ?? '';
  return first ? first.slice(0, 12) : null;
};

export type RecordFormSubmissionInput = {
  formKey: FormKey;
  source?: string | null;
  email?: string | null;
  payload: SubmissionPayload;
  request: Request;
  /** PENDING: ainda vai tentar avisar por e-mail. SKIPPED: este formulário não avisa por e-mail (ou o aviso está pausado). */
  notifyStatus: Extract<FormNotifyStatus, 'PENDING' | 'SKIPPED'>;
  waitlistEntryId?: string | null;
  consent?: { text: string; version: string } | null;
};

/** Grava a submissão. Lança se não conseguir: quem chama NÃO pode mostrar sucesso nesse caso. */
export async function recordFormSubmission(input: RecordFormSubmissionInput, db: Db = prisma) {
  const { referrer, utm } = readReferrer(input.request);
  return db.formSubmission.create({
    data: {
      formKey: input.formKey,
      source: input.source ?? null,
      email: input.email ? input.email.trim().toLowerCase().slice(0, 254) : null,
      payload: clampPayload(input.payload),
      locale: readLocale(input.request),
      ...(input.consent ? { consentText: input.consent.text.slice(0, 300), consentVersion: input.consent.version.slice(0, 40), consentAt: new Date() } : {}),
      ipHash: hashIp(firstIp(input.request)),
      userAgent: (input.request.headers.get('user-agent') ?? '').slice(0, MAX_UA) || null,
      referrer,
      ...(utm ? { utm } : {}),
      notifyStatus: input.notifyStatus,
      waitlistEntryId: input.waitlistEntryId ?? null,
    },
    select: { id: true },
  });
}

/** Resultado do aviso por e-mail. O erro guardado é curto e sem dados pessoais. */
export async function markNotifyResult(id: string, result: { ok: true } | { ok: false; error: string }) {
  await prisma.formSubmission.update({
    where: { id },
    data: result.ok
      ? { notifyStatus: 'SENT', notifiedAt: new Date(), notifyError: null }
      : { notifyStatus: 'FAILED', notifyError: result.error.replace(/\S+@\S+/g, '[e-mail]').slice(0, 200) },
  });
}
