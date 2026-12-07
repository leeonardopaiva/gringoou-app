import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

// Simula produção com o Upstash configurado, mas FORA DO AR (porta que ninguém atende). Só neste processo de teste.
(process.env as Record<string, string>).NODE_ENV = 'production';
process.env.UPSTASH_REDIS_REST_URL = 'http://127.0.0.1:9';
process.env.UPSTASH_REDIS_REST_TOKEN = 'token-de-teste-local';

const { consumeRateLimit, degradedRateLimitConfig } = await import('@/lib/rate-limit');

describe('F-02: limite de taxa com o Redis indisponível', () => {
  test('rotas de autenticação ficam com um teto mais apertado; as demais mantêm o limite normal; ninguém é bloqueado de cara', async () => {
    assert.equal(degradedRateLimitConfig({ scope: 'edge:auth', key: 'ip:1', max: 15, windowMs: 1000 }).max, 5);
    assert.equal(degradedRateLimitConfig({ scope: 'auth:register', key: 'ip:1', max: 8, windowMs: 1000 }).max, 2);
    assert.equal(degradedRateLimitConfig({ scope: 'auth:magic-link', key: 'ip:1', max: 2, windowMs: 1000 }).max, 1, 'nunca abaixo de 1');
    assert.equal(degradedRateLimitConfig({ scope: 'community:post', key: 'ip:1', max: 9, windowMs: 1000 }).max, 9);

    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')); };
    try {
      // Login: o 1º ao 5º passam (todos NÃO são bloqueados de início); o 6º, não.
      const login: boolean[] = [];
      for (let attempt = 0; attempt < 7; attempt += 1) {
        login.push((await consumeRateLimit({ scope: 'edge:auth', key: 'ip:teste', max: 15, windowMs: 60_000 })).allowed);
      }
      assert.deepEqual(login, [true, true, true, true, true, false, false]);

      // Rota comum: segue com o limite original (3).
      const posts: boolean[] = [];
      for (let attempt = 0; attempt < 4; attempt += 1) {
        posts.push((await consumeRateLimit({ scope: 'community:post', key: 'user:teste', max: 3, windowMs: 60_000 })).allowed);
      }
      assert.deepEqual(posts, [true, true, true, false]);
    } finally {
      console.error = original;
    }

    // O alerta é registrado, uma vez por minuto (não uma por requisição).
    const alerts = errors.filter((line) => line.includes('rate_limit_degraded'));
    assert.equal(alerts.length, 1);
    const parsed = JSON.parse(alerts[0]);
    assert.equal(parsed.reason, 'redis_error');
    assert.equal(parsed.scope, 'edge:auth');
  });
});
