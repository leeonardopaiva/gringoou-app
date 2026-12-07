import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';

// Variáveis lidas quando os módulos carregam: definidas ANTES dos imports dinâmicos (só neste processo de teste).
process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.ADMIN_EMAILS = 'chefe@example.com';
process.env.PRIVATE_BETA_ENABLED = 'false';
process.env.NEXT_PUBLIC_PASSWORD_AUTH_ENABLED = 'true';

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { authOptions, getServerAuthSession } = await import('@/lib/auth');
const { hashPassword } = await import('@/lib/password-auth');
const { suspendUser } = await import('@/lib/content-moderation');
const registerRoute = await import('@/app/api/auth/register/route');
const { createSimpleCaptcha } = await import('@/lib/simple-captcha');

const STRONG = 'Senha#Forte1';
const authorize = async (email: string, password: string) => {
  const provider = authOptions.providers.find((item) => item.id === 'credentials') as unknown as { options?: { authorize?: Function }; authorize?: Function };
  const fn = provider.options?.authorize ?? provider.authorize;
  assert.ok(fn, 'provedor de senha não encontrado');
  return fn({ email, password }, {});
};
const signIn = (input: Record<string, unknown>) => (authOptions.callbacks!.signIn as Function)(input);
const google = (email: string, verified = true) => ({
  user: { id: 'google-oauth-id', email },
  account: { provider: 'google', type: 'oauth', providerAccountId: `g-${email}` },
  profile: { email, email_verified: verified },
});

/** Cadastro pela rota real, com o desafio matemático resolvido como uma pessoa resolveria. */
const registerByRoute = async (email: string, password: string) => {
  const captcha = createSimpleCaptcha();
  const [left, operator, right] = captcha.prompt.replace(' = ?', '').split(' ');
  const answer = operator === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
  return registerRoute.POST(new Request('http://localhost/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250) + 1}` },
    body: JSON.stringify({ email, password, captchaToken: captcha.token, captchaAnswer: String(answer) }),
  }));
};

describe('login e e-mail confirmado (banco local)', () => {
  beforeEach(async () => {
    await wipeAll();
    setTestSession(null);
  });
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('F-01: cadastro por senha com e-mail alheio perde a senha quando o dono entra pelo Google', async () => {
    const response = await registerByRoute('vitima@example.com', STRONG);
    assert.equal(response.status, 200);
    const created = await prisma.user.findUniqueOrThrow({ where: { email: 'vitima@example.com' } });
    assert.ok(created.passwordHash);
    assert.equal(created.emailVerified, null);
    // Antes de confirmar o e-mail, nem o atacante entra.
    assert.equal(await authorize('vitima@example.com', STRONG), null);
    // Rastros que o atacante deixou na conta.
    await prisma.session.create({ data: { sessionToken: 'tok-atacante', userId: created.id, expires: new Date(Date.now() + 3_600_000) } });
    await prisma.passwordResetToken.create({ data: { userId: created.id, tokenHash: 'hash-qualquer', expiresAt: new Date(Date.now() + 3_600_000) } });

    // O dono do e-mail entra pelo Google.
    assert.equal(await signIn(google('vitima@example.com')), true);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(after.passwordHash, null, 'a senha do atacante precisa ser apagada');
    assert.ok(after.emailVerified);
    assert.equal(await prisma.session.count({ where: { userId: created.id } }), 0);
    assert.equal(await prisma.passwordResetToken.count({ where: { userId: created.id } }), 0);
    assert.equal(await authorize('vitima@example.com', STRONG), null, 'o atacante não entra mais com a senha dele');
  });

  test('F-01: o mesmo vale para o link enviado ao e-mail', async () => {
    await registerByRoute('vitima2@example.com', STRONG);
    const created = await prisma.user.findUniqueOrThrow({ where: { email: 'vitima2@example.com' } });
    assert.equal(await signIn({ user: { id: created.id, email: created.email }, account: { provider: 'email', type: 'email' } }), true);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(after.passwordHash, null);
    assert.ok(after.emailVerified);
    assert.equal(await authorize('vitima2@example.com', STRONG), null);
  });

  test('F-01: conta que já tinha o e-mail confirmado mantém a senha ao vincular o Google', async () => {
    await makeUser({ email: 'antiga@example.com', passwordHash: await hashPassword(STRONG), emailVerified: new Date() });
    assert.equal(await signIn(google('antiga@example.com')), true);
    const kept = await prisma.user.findUniqueOrThrow({ where: { email: 'antiga@example.com' } });
    assert.ok(kept.passwordHash);
    assert.ok(await authorize('antiga@example.com', STRONG));
  });

  test('F-01: ADMIN_EMAILS só promove com o e-mail comprovado', async () => {
    // Cadastro por senha sem confirmação: nunca vira admin, mesmo se alguém conseguisse chegar ao callback.
    await registerByRoute('chefe@example.com', STRONG);
    const pending = await prisma.user.findUniqueOrThrow({ where: { email: 'chefe@example.com' } });
    await signIn({ user: { id: pending.id, email: pending.email }, account: { provider: 'credentials', type: 'credentials' } });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: pending.id } })).role, 'USER');

    // Google sem e-mail verificado: recusado e sem promoção.
    assert.equal(await signIn(google('chefe@example.com', false)), false);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: pending.id } })).role, 'USER');

    // O dono de verdade entra pelo Google (e-mail verificado): vira ADMIN e a senha do cadastro pendente some.
    assert.equal(await signIn({ ...google('chefe@example.com'), user: { id: pending.id, email: 'chefe@example.com' } }), true);
    const boss = await prisma.user.findUniqueOrThrow({ where: { id: pending.id } });
    assert.equal(boss.role, 'ADMIN');
    assert.equal(boss.passwordHash, null);
  });

  test('suspenso: senha, Google e link mágico são recusados', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const person = await makeUser({ email: 'suspenso@example.com', passwordHash: await hashPassword(STRONG), emailVerified: new Date() });
    assert.ok(await authorize('suspenso@example.com', STRONG), 'antes da suspensão entra normalmente');

    await suspendUser({ id: moderator.id, role: 'MODERATOR' }, person.id, { reason: 'teste' });

    assert.equal(await authorize('suspenso@example.com', STRONG), null, 'senha');
    assert.equal(await signIn(google('suspenso@example.com')), false, 'Google');
    assert.equal(await signIn({ user: { id: person.id, email: 'suspenso@example.com' }, account: { provider: 'email', type: 'email' } }), false, 'link mágico');
    assert.equal(await signIn({ user: { id: person.id, email: 'suspenso@example.com' }, account: { provider: 'credentials', type: 'credentials' } }), false, 'senha (callback)');
  });

  test('sessão derrubada: quem já estava logado perde a sessão assim que é suspenso, e a recupera ao ser reativado', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const person = await makeUser();
    setTestSession(person.id);
    assert.equal((await getServerAuthSession())?.user?.id, person.id);

    await suspendUser({ id: moderator.id, role: 'MODERATOR' }, person.id, {});
    const dropped = await getServerAuthSession();
    assert.equal(dropped?.user?.id, undefined, 'sem usuário na sessão');

    await prisma.user.update({ where: { id: person.id }, data: { suspendedAt: null } });
    assert.equal((await getServerAuthSession())?.user?.id, person.id);
  });

  test('F-08: senha acima de 128 caracteres e JSON quebrado voltam 400, não 500', async () => {
    const longPassword = `Aa1!${'x'.repeat(200)}`;
    const tooLong = await registerByRoute('longa@example.com', longPassword);
    assert.equal(tooLong.status, 400);
    const broken = await registerRoute.POST(new Request('http://localhost/api/auth/register', { method: 'POST', headers: { 'x-forwarded-for': '10.1.1.1' }, body: '{quebrado' }));
    assert.equal(broken.status, 400);
    assert.equal(await prisma.user.count({ where: { email: 'longa@example.com' } }), 0);
  });
});
