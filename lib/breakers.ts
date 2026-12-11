import 'server-only';
import { Redis } from '@upstash/redis';
import { NextResponse } from 'next/server';
import { BREAKER_REASON_MAX, getBreakerDefinition, type BreakerRecord } from '@/lib/breakers-catalog';

/**
 * Disjuntores: liga e desliga funções sem deploy.
 *
 * Armazenamento: Upstash Redis (o mesmo do limite de requisições; sem migration e sem variável nova). Sem as
 * credenciais do Upstash (desenvolvimento, testes), o estado fica na memória do processo e vale só nele; a tela
 * avisa quando é esse o caso. Cada disjuntor é uma chave `gringoou:breaker:<chave>` com um JSON pequeno.
 *
 * Leitura de rotina usa cache de até 15 s por instância; a liberação em lote, o teste e a tela leem direto
 * (`fresh: true`). Se a leitura falhar, vale o último estado que esta instância leu (para uma falha não religar o
 * que foi pausado); sem leitura anterior: failOpen segue como ativo e failClosed trata como pausado.
 * Disjuntor essencial NUNCA abre, mesmo que exista um valor guardado.
 */

export const BREAKER_CACHE_MS = 15_000;
const KEY_PREFIX = 'gringoou:breaker:';

export type BreakerStore = {
  kind: 'upstash' | 'memory';
  get: (key: string) => Promise<BreakerRecord | null>;
  set: (key: string, record: BreakerRecord) => Promise<void>;
};

const parseRecord = (raw: unknown): BreakerRecord | null => {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  return {
    paused: item.paused === true,
    reason: typeof item.reason === 'string' ? item.reason : null,
    byId: typeof item.byId === 'string' ? item.byId : null,
    at: typeof item.at === 'string' ? item.at : null,
  };
};

declare global {
  var __gringoouBreakerMemory: Map<string, BreakerRecord> | undefined;
  var __gringoouBreakerCache: Map<string, { at: number; record: BreakerRecord | null; unreadable: boolean }> | undefined;
}

const memory = (globalThis.__gringoouBreakerMemory ??= new Map<string, BreakerRecord>());
const cache = (globalThis.__gringoouBreakerCache ??= new Map());

const memoryStore: BreakerStore = {
  kind: 'memory',
  get: async (key) => memory.get(key) ?? null,
  set: async (key, record) => {
    memory.set(key, record);
  },
};

const hasUpstash = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

let upstashStore: BreakerStore | null = null;
const getUpstashStore = (): BreakerStore => {
  if (upstashStore) return upstashStore;
  const redis = Redis.fromEnv({ retry: { retries: 1, backoff: () => 150 } });
  upstashStore = {
    kind: 'upstash',
    get: async (key) => parseRecord(await redis.get(`${KEY_PREFIX}${key}`)),
    set: async (key, record) => {
      await redis.set(`${KEY_PREFIX}${key}`, JSON.stringify(record));
    },
  };
  return upstashStore;
};

let storeOverride: BreakerStore | null = null;

/** Só para testes: troca o armazenamento (ou volta ao normal com null) e limpa o cache. */
export const setBreakerStoreForTests = (store: BreakerStore | null) => {
  storeOverride = store;
  cache.clear();
  if (!store) memory.clear();
};

export const getBreakerStore = (): BreakerStore => storeOverride ?? (hasUpstash() ? getUpstashStore() : memoryStore);

export type BreakerCheck = {
  open: boolean;
  record: BreakerRecord | null;
  /** O estado não pôde ser lido; `open` segue o failMode do catálogo. */
  unreadable: boolean;
};

const CLOSED: BreakerCheck = { open: false, record: null, unreadable: false };

/** Lê o estado de um disjuntor. Nunca lança erro. */
export async function checkBreaker(key: string, options: { fresh?: boolean } = {}): Promise<BreakerCheck> {
  const definition = getBreakerDefinition(key);
  // Essencial ou desconhecido: nunca bloqueia (desconhecido não pode derrubar um fluxo por erro de digitação).
  if (!definition || definition.essential) return CLOSED;

  const now = Date.now();
  if (!options.fresh) {
    const hit = cache.get(key);
    if (hit && now - hit.at < BREAKER_CACHE_MS) {
      return resolve(hit.record, hit.unreadable, definition.failMode);
    }
  }

  let record: BreakerRecord | null = null;
  let unreadable = false;
  try {
    record = await getBreakerStore().get(key);
  } catch (error) {
    console.error('[breaker] não foi possível ler o estado', key, error instanceof Error ? error.message : 'unknown');
    const last = cache.get(key);
    if (last && !last.unreadable) {
      cache.set(key, { ...last, at: now });
      return resolve(last.record, false, definition.failMode);
    }
    unreadable = true;
  }
  cache.set(key, { at: now, record, unreadable });
  return resolve(record, unreadable, definition.failMode);
}

const resolve = (record: BreakerRecord | null, unreadable: boolean, failMode: 'failOpen' | 'failClosed'): BreakerCheck => {
  if (unreadable) return { open: failMode === 'failClosed', record: null, unreadable: true };
  return { open: Boolean(record?.paused), record, unreadable: false };
};

export const isBreakerOpen = async (key: string, options: { fresh?: boolean } = {}) => (await checkBreaker(key, options)).open;

/**
 * Para rotas de API: devolve a resposta pronta (ou null se pode seguir).
 * `status` padrão 503; a liberação de acessos usa 409. O corpo tem sempre `code: 'BREAKER_OPEN'`.
 */
export async function breakerBlock(key: string, options: { fresh?: boolean; status?: number; headers?: HeadersInit } = {}) {
  const check = await checkBreaker(key, { fresh: options.fresh });
  if (!check.open) return null;
  const definition = getBreakerDefinition(key);
  return NextResponse.json(
    { error: definition?.userMessage || 'Esta função está pausada por enquanto.', code: 'BREAKER_OPEN', breaker: key },
    { status: options.status ?? 503, headers: options.headers },
  );
}

export type BreakerChange = { ok: true; record: BreakerRecord } | { ok: false; status: number; error: string; code?: string };

/** Pausa ou religa. Recusa essenciais e pausa sem motivo; devolve falha clara se não conseguir gravar. */
export async function setBreakerState(input: { key: string; paused: boolean; reason?: string | null; actorId: string }): Promise<BreakerChange> {
  const definition = getBreakerDefinition(input.key);
  if (!definition) return { ok: false, status: 404, error: 'Disjuntor desconhecido.' };
  if (definition.essential) {
    return { ok: false, status: 403, error: 'Este item é essencial e não pode ser pausado.', code: 'BREAKER_LOCKED' };
  }
  const reason = (input.reason ?? '').trim().slice(0, BREAKER_REASON_MAX);
  if (input.paused && !reason) return { ok: false, status: 400, error: 'Informe o motivo para pausar.', code: 'REASON_REQUIRED' };

  const record: BreakerRecord = { paused: input.paused, reason: reason || null, byId: input.actorId, at: new Date().toISOString() };
  try {
    await getBreakerStore().set(input.key, record);
  } catch (error) {
    console.error('[breaker] não foi possível gravar o estado', input.key, error instanceof Error ? error.message : 'unknown');
    return { ok: false, status: 503, error: 'Não foi possível salvar agora. Nada foi alterado. Tente novamente.', code: 'STORE_UNAVAILABLE' };
  }
  cache.set(input.key, { at: Date.now(), record, unreadable: false });
  return { ok: true, record };
}
