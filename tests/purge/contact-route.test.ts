import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { NextRequest } from 'next/server';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
delete process.env.VERCEL_ENV;
delete process.env.CONTACT_EMAIL;
delete process.env.PRE_LAUNCH_GATE_ENABLED;

const { middleware } = await import('@/middleware');
const route = await import('@/app/api/contact/route');
const { createContactCaptcha, verifyContactCaptcha } = await import('@/lib/contact-captcha');

let ipCounter = 0;
const nextIp = () => `10.20.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

const viaMiddleware = (method: string, path: string) =>
  middleware(new NextRequest(`http://localhost${path}`, { method, headers: { 'x-forwarded-for': nextIp() } }));

const passesThrough = (response: Response) => response.status !== 401 && response.headers.get('x-middleware-next') === '1';

describe('/api/contact no middleware', () => {
  test('GET e POST anônimos em /api/contact passam', async () => {
    assert.ok(passesThrough(await viaMiddleware('GET', '/api/contact')));
    assert.ok(passesThrough(await viaMiddleware('POST', '/api/contact')));
  });

  test('outros caminhos (prefixo) continuam exigindo sessão', async () => {
    for (const path of ['/api/contact/x', '/api/contactxyz', '/api/contact/']) {
      for (const method of ['GET', 'POST']) {
        const response = await viaMiddleware(method, path);
        assert.equal(response.status, 401, `${method} ${path}`);
      }
    }
  });

  test('outros métodos em /api/contact continuam exigindo sessão', async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const response = await viaMiddleware(method, '/api/contact');
      assert.equal(response.status, 401, method);
    }
  });

  test('as demais rotas /api continuam exigindo sessão', async () => {
    for (const [method, path] of [['GET', '/api/posts'], ['POST', '/api/posts'], ['GET', '/api/me/profile'], ['POST', '/api/admin/bulk-delete']]) {
      assert.equal((await viaMiddleware(method, path)).status, 401, `${method} ${path}`);
    }
  });
});

describe('/api/contact: captcha e configuração (falha fechada)', () => {
  const original = { secret: process.env.NEXTAUTH_SECRET, vercel: process.env.VERCEL_ENV, contact: process.env.CONTACT_EMAIL };
  beforeEach(() => {
    process.env.NEXTAUTH_SECRET = original.secret;
    delete process.env.VERCEL_ENV;
    delete process.env.CONTACT_EMAIL;
  });
  afterEach(() => {
    process.env.NEXTAUTH_SECRET = original.secret;
    delete process.env.VERCEL_ENV;
    delete process.env.CONTACT_EMAIL;
  });

  const post = (body: unknown) =>
    route.POST(new Request('http://localhost/api/contact', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() }, body: JSON.stringify(body) }));
  const get = (ip = nextIp()) => route.GET(new Request('http://localhost/api/contact', { headers: { 'x-forwarded-for': ip } }));

  test('captcha válido é aceito e resposta errada é recusada', () => {
    const captcha = createContactCaptcha();
    assert.ok(captcha);
    const [a, b] = captcha.question.split(' + ').map(Number);
    assert.equal(verifyContactCaptcha(captcha.token, String(a + b)), true);
    assert.equal(verifyContactCaptcha(captcha.token, String(a + b + 1)), false);
  });

  test('produção sem NEXTAUTH_SECRET: captcha falha fechado (503 no GET e no POST)', async () => {
    process.env.VERCEL_ENV = 'production';
    delete process.env.NEXTAUTH_SECRET;
    assert.equal(createContactCaptcha(), null);
    assert.equal(verifyContactCaptcha('1.abc', '1'), false);
    assert.equal((await get()).status, 503);
    const response = await post({ name: 'Ana', email: 'ana@exemplo.com', message: 'Olá, tudo bem?', captchaToken: 'x', captchaAnswer: '1' });
    assert.equal(response.status, 503);
    assert.doesNotMatch(JSON.stringify(await response.json()), /NEXTAUTH|secret/i);
  });

  test('fora de produção sem NEXTAUTH_SECRET ainda funciona (segredo só de desenvolvimento)', () => {
    delete process.env.NEXTAUTH_SECRET;
    assert.ok(createContactCaptcha());
  });

  test('CONTACT_EMAIL vazio: erro amigável 503, sem detalhes', async () => {
    process.env.CONTACT_EMAIL = '';
    const captcha = createContactCaptcha()!;
    const [a, b] = captcha.question.split(' + ').map(Number);
    const response = await post({ name: 'Ana', email: 'ana@exemplo.com', message: 'Olá, tudo bem?', captchaToken: captcha.token, captchaAnswer: String(a + b) });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.match(body.error, /Não foi possível enviar agora/);
    assert.doesNotMatch(JSON.stringify(body), /CONTACT_EMAIL/);
  });

  test('POST com resposta errada do captcha pede nova soma; honeypot preenchido é recusado', async () => {
    const captcha = createContactCaptcha()!;
    const wrong = await post({ name: 'Ana', email: 'ana@exemplo.com', message: 'Olá, tudo bem?', captchaToken: captcha.token, captchaAnswer: '0' });
    assert.equal(wrong.status, 400);
    assert.equal((await wrong.json()).captcha, 'retry');
    const bot = await post({ name: 'Bot', email: 'bot@exemplo.com', message: 'spam spam', website: 'http://x', captchaToken: captcha.token, captchaAnswer: '0' });
    // O schema já recusa o campo escondido preenchido (400): nada chega ao envio de e-mail.
    assert.equal(bot.status, 400);
  });

  test('GET do captcha tem limite de 30 por hora por IP', async () => {
    const ip = nextIp();
    for (let i = 0; i < 30; i += 1) assert.equal((await get(ip)).status, 200, `tentativa ${i + 1}`);
    assert.equal((await get(ip)).status, 429);
  });
});
