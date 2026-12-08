import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';

// Sem SMTP e em modo de desenvolvimento: o teste só escreve no log e NÃO gera comprovante.
process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
for (const name of ['EMAIL_SERVER_HOST', 'EMAIL_SERVER_PORT', 'EMAIL_SERVER_USER', 'EMAIL_SERVER_PASSWORD', 'EMAIL_FROM', 'VERCEL_ENV', 'ADMIN_MFA_REQUIRED']) delete process.env[name];
process.env.DEV_AUTH_ENABLED = 'true';

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { setTestCookies } = await import('./support/next-headers-stub.mjs');
const release = await import('@/app/api/admin/waitlist/release/route');
const testRoute = await import('@/app/api/admin/waitlist/release/test/route');

const call = (handler: (request: Request) => Promise<Response>, body: unknown) =>
  handler(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.8.8.8' }, body: JSON.stringify(body) }));

describe('liberação por lote em modo desenvolvimento / sem SMTP', () => {
  beforeEach(async () => {
    await wipeAll();
    setTestSession(null);
    setTestCookies({});
  });
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('o teste não gera comprovante, avisa que nada foi enviado de verdade e não altera usuários', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    setTestSession(admin.id);
    await prisma.waitlistEntry.create({ data: { email: 'fila@lista.example', name: 'Fila' } });

    const original = console.log;
    console.log = () => undefined; // o envio de desenvolvimento escreve a mensagem no log
    let response: Response;
    try { response = await call(testRoute.POST, { to: 'qa@exemplo.com' }); } finally { console.log = original; }

    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.sent, false);
    assert.equal(payload.mode, 'console');
    assert.equal('proof' in payload, false);
    assert.match(payload.message, /nada foi enviado de verdade/i);

    const entry = await prisma.waitlistEntry.findFirstOrThrow();
    assert.equal(entry.status, 'PENDING');
    assert.equal(await prisma.invite.count(), 0);
  });

  test('sem comprovante a liberação continua recusada mesmo em desenvolvimento', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    setTestSession(admin.id);
    const response = await call(release.POST, { limit: 1 });
    assert.equal(response.status, 403);
  });
});
