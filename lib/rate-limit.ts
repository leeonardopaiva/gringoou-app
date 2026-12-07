import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

type RateLimitConfig = {
  scope: string;
  key: string;
  max: number;
  windowMs: number;
};

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __gringoouRateLimitStore: Map<string, RateLimitEntry> | undefined;
  // eslint-disable-next-line no-var
  var __gringoouRateLimitOps: number | undefined;
  // eslint-disable-next-line no-var
  var __gringoouUpstashRateLimiters: Map<string, Ratelimit> | undefined;
}

const localRateLimitStore =
  globalThis.__gringoouRateLimitStore ?? new Map<string, RateLimitEntry>();

if (!globalThis.__gringoouRateLimitStore) {
  globalThis.__gringoouRateLimitStore = localRateLimitStore;
}

if (!globalThis.__gringoouRateLimitOps) {
  globalThis.__gringoouRateLimitOps = 0;
}

const upstashRateLimiters =
  globalThis.__gringoouUpstashRateLimiters ?? new Map<string, Ratelimit>();

if (!globalThis.__gringoouUpstashRateLimiters) {
  globalThis.__gringoouUpstashRateLimiters = upstashRateLimiters;
}

const hasUpstashCredentials = Boolean(
  process.env.NODE_ENV === 'production' &&
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
);

// Poucas tentativas e esperas curtas: se o Upstash estiver fora, a requisição cai logo para o limite local.
const upstashRedis = hasUpstashCredentials ? Redis.fromEnv({ retry: { retries: 2, backoff: (attempt) => 100 * (attempt + 1) } }) : null;

/**
 * Rotas de autenticação e de código por SMS: onde a falta de limite abre espaço para força bruta.
 * Com o Redis fora, estas recebem um teto mais apertado (em memória), mas nunca bloqueio total.
 */
const STRICT_SCOPE_PATTERN = /^(edge:auth|auth:|ads:register|admin:mfa|invite:validate|phone:verify-check|pre-launch:)/;
const DEGRADED_DIVISOR = 3;

export const degradedRateLimitConfig = (config: RateLimitConfig): RateLimitConfig =>
  STRICT_SCOPE_PATTERN.test(config.scope) ? { ...config, max: Math.max(1, Math.floor(config.max / DEGRADED_DIVISOR)) } : config;

let lastDegradedAlertAt = 0;
const DEGRADED_ALERT_INTERVAL_MS = 60_000;

/** Alerta no log do servidor (no máximo 1 por minuto por instância). Procure por `rate_limit_degraded` nos logs. */
const alertDegraded = (reason: 'redis_error' | 'redis_not_configured', scope: string, error?: unknown) => {
  const now = Date.now();
  if (now - lastDegradedAlertAt < DEGRADED_ALERT_INTERVAL_MS) return;
  lastDegradedAlertAt = now;
  console.error(JSON.stringify({ event: 'rate_limit_degraded', reason, scope, detail: error instanceof Error ? error.name : undefined }));
};

const toDurationString = (windowMs: number) => {
  if (windowMs % 86_400_000 === 0) {
    return `${windowMs / 86_400_000} d` as const;
  }

  if (windowMs % 3_600_000 === 0) {
    return `${windowMs / 3_600_000} h` as const;
  }

  if (windowMs % 60_000 === 0) {
    return `${windowMs / 60_000} m` as const;
  }

  if (windowMs % 1000 === 0) {
    return `${windowMs / 1000} s` as const;
  }

  return `${windowMs} ms` as const;
};

const getUpstashLimiter = (scope: string, max: number, windowMs: number) => {
  const limiterKey = `${scope}:${max}:${windowMs}`;
  const existingLimiter = upstashRateLimiters.get(limiterKey);

  if (existingLimiter) {
    return existingLimiter;
  }

  const nextLimiter = new Ratelimit({
    redis: upstashRedis!,
    limiter: Ratelimit.fixedWindow(max, toDurationString(windowMs)),
    prefix: `@gringoou/ratelimit/${scope}`,
  });

  upstashRateLimiters.set(limiterKey, nextLimiter);

  return nextLimiter;
};

const cleanupExpiredEntries = (now: number) => {
  globalThis.__gringoouRateLimitOps = (globalThis.__gringoouRateLimitOps ?? 0) + 1;

  if (
    (globalThis.__gringoouRateLimitOps ?? 0) % 200 !== 0 &&
    localRateLimitStore.size < 2000
  ) {
    return;
  }

  for (const [entryKey, entry] of localRateLimitStore.entries()) {
    if (entry.resetAt <= now) {
      localRateLimitStore.delete(entryKey);
    }
  }
};

const consumeLocalRateLimit = ({
  scope,
  key,
  max,
  windowMs,
}: RateLimitConfig): RateLimitResult => {
  const now = Date.now();
  cleanupExpiredEntries(now);

  const entryKey = `${scope}:${key}`;
  const currentEntry = localRateLimitStore.get(entryKey);

  if (!currentEntry || currentEntry.resetAt <= now) {
    const nextEntry = {
      count: 1,
      resetAt: now + windowMs,
    };

    localRateLimitStore.set(entryKey, nextEntry);

    return {
      allowed: true,
      remaining: Math.max(0, max - nextEntry.count),
      resetAt: nextEntry.resetAt,
    };
  }

  currentEntry.count += 1;
  localRateLimitStore.set(entryKey, currentEntry);

  return {
    allowed: currentEntry.count <= max,
    remaining: Math.max(0, max - currentEntry.count),
    resetAt: currentEntry.resetAt,
  };
};

export const getRequestIp = (request: Request) => {
  const forwardedFor = request.headers.get('x-forwarded-for');

  if (forwardedFor) {
    return forwardedFor.split(',')[0]?.trim() || 'unknown';
  }

  return request.headers.get('x-real-ip') || 'unknown';
};

export const getRateLimitKey = (request: Request, userId?: string | null) =>
  userId ? `user:${userId}` : `ip:${getRequestIp(request)}`;

export const consumeRateLimit = async (
  config: RateLimitConfig,
): Promise<RateLimitResult> => {
  if (!upstashRedis) {
    // Em produção sem Upstash configurado o limite vale só dentro de cada instância.
    if (process.env.NODE_ENV === 'production') alertDegraded('redis_not_configured', config.scope);
    return consumeLocalRateLimit(config);
  }

  try {
    const limiter = getUpstashLimiter(config.scope, config.max, config.windowMs);
    const result = await limiter.limit(config.key);

    return {
      allowed: result.success,
      remaining: result.remaining,
      resetAt: result.reset,
    };
  } catch (error) {
    alertDegraded('redis_error', config.scope, error);
    return consumeLocalRateLimit(degradedRateLimitConfig(config));
  }
};

export const buildRateLimitHeaders = (result: RateLimitResult) => ({
  'X-RateLimit-Remaining': String(result.remaining),
  'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
});

export const isDistributedRateLimitEnabled = hasUpstashCredentials;
