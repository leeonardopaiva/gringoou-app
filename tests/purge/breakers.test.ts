import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

// SMTP "de mentira" local: o envio real roda, mas nada sai da máquina.
const { startSmtpSink } = await import('./support/smtp-sink.ts');
const sink = await startSmtpSink();

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.EMAIL_SERVER_HOST = '127.0.0.1';
process.env.EMAIL_SERVER_PORT = String(sink.port);
process.env.EMAIL_SERVER_USER = 'teste';
process.env.EMAIL_SERVER_PASSWORD = 'teste';
process.env.EMAIL_FROM = 'Gringoou <noreply@gringoou.test>';
process.env.ROOT_ADMIN_EMAILS = 'raiz@example.com';
process.env.PRIVATE_BETA_ENABLED = 'false';
delete process.env.VERCEL_ENV;
delete process.env.ADMIN_MFA_REQUIRED;
delete process.env.CONTACT_EMAIL;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const { makeBanner, makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { setTestCookies } = await import('./support/next-headers-stub.mjs');
const breakersRoute = await import('@/app/api/admin/breakers/route');
const summaryRoute = await import('@/app/api/admin/breakers/summary/route');
const release = await import('@/app/api/admin/waitlist/release/route');
const testRoute = await import('@/app/api/admin/waitlist/release/test/route');
const waitlistRoute = await import('@/app/api/waitlist/route');
const registerRoute = await import('@/app/api/auth/register/route');
const contactRoute = await import('@/app/api/contact/route');
const { BREAKERS, getBreakerDefinition } = await import('@/lib/breakers-catalog');
const { checkBreaker, isBreakerOpen, setBreakerState, setBreakerStoreForTests, getBreakerStore } = await import('@/lib/breakers');
const { issueReleaseProof } = await import('@/lib/release-proof');
const { releaseTemplateHash } = await import('@/lib/release-email');
const { sendAdModerationEmail } = await import('@/lib/ads/moderation-email');
const { alertPaymentForDeletedCampaign } = await import('@/lib/ads/orphan-payment-alert');
const { createContactCaptcha } = await import('@/lib/contact-captcha');
const { createSimpleCaptcha } = await import('@/lib/simple-captcha');
const { authOptions } = await import('@/lib/auth');
const { hashPassword } = await import('@/lib/password-auth');

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SECRET = process.env.NEXTAUTH_SECRET as string;
const STRONG = 'Senha#Forte1';

let ipCounter = 0;
const nextIp = () => `10.30.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
const json = (url: string, method: string, body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const captureAudit = async (run: () => Promise<unknown>) => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { await run(); } finally { console.info = original; }
  return lines.flatMap((line) => { try { const parsed = JSON.parse(line); return parsed?.event === 'admin_audit' ? [parsed] : []; } catch { return []; } });
};
const silenced = async <T>(run: () => Promise<T>) => {
  const original = { warn: console.warn, error: console.error };
  console.warn = () => undefined;
  console.error = () => undefined;
  try { return await run(); } finally { console.warn = original.warn; console.error = original.error; }
};

const pause = (key: string, reason = 'teste') => setBreakerState({ key, paused: true, reason, actorId: 'admin-teste' });
const entry = (n: number) => prisma.waitlistEntry.create({ data: { email: `fila${n}@lista.example`, name: `Pessoa ${n}`, country: 'Brasil' } });
const snapshot = async () => ({
  entries: await prisma.waitlistEntry.findMany({ orderBy: { email: 'asc' }, select: { email: true, status: true, invitedAt: true, accessEmailSentAt: true } }),
  invites: await prisma.invite.count(),
});

describe('disjuntores (banco local, Upstash ausente = memória, SMTP de mentira)', () => {
  before(async () => { await wipeAll(); });
  beforeEach(async () => {
    await wipeAll();
    sink.clear();
    setBreakerStoreForTests(null);
    setTestSession(null);
    setTestCookies({});
    process.env.NEXTAUTH_SECRET = SECRET;
    delete process.env.ADMIN_MFA_REQUIRED;
    delete process.env.VERCEL_ENV;
  });
  after(async () => {
    setBreakerStoreForTests(null);
    await wipeAll();
    await prisma.$disconnect();
    await sink.close();
  });

  const loginRoot = async () => {
    const root = await makeUser({ role: 'ADMIN', email: 'raiz@example.com' });
    setTestSession(root.id);
    return root;
  };
  const loginAdmin = async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    setTestSession(admin.id);
    return admin;
  };

  // --- catálogo ---------------------------------------------------------------------------------------------

  test('catálogo: essenciais travados (login, redefinição, MFA, Stripe, a própria tela) e envio em massa failClosed', () => {
    const essentialKeys = BREAKERS.filter((item) => item.essential).map((item) => item.key).sort();
    assert.deepEqual(essentialKeys, ['lock.admin-mfa', 'lock.breakers', 'lock.login', 'lock.password-reset', 'lock.stripe-webhook']);
    assert.equal(getBreakerDefinition('email.access-granted')?.failMode, 'failClosed');
    for (const item of BREAKERS.filter((candidate) => !candidate.essential)) {
      assert.ok(item.userMessage.length > 5, `${item.key} sem mensagem ao usuário`);
      assert.equal(new Set(BREAKERS.map((other) => other.key)).size, BREAKERS.length);
    }
  });

  test('o webhook do Stripe e o SMS do MFA do administrador não consultam disjuntores', () => {
    for (const path of ['app/api/webhooks/stripe/route.ts', 'lib/admin-mfa.ts', 'app/api/admin/mfa/route.ts', 'lib/email-auth.ts', 'lib/auth.ts']) {
      assert.equal(read(path).includes('@/lib/breakers'), false, `${path} não pode depender de disjuntor`);
    }
  });

  // --- API da tela --------------------------------------------------------------------------------------------

  test('API: anônimo 401, usuário comum e administrador comum 403 (só o administrador raiz altera)', async () => {
    const common = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const attempts: Array<[string, () => Promise<Response>]> = [
      ['GET', () => breakersRoute.GET()],
      ['POST', () => breakersRoute.POST(json('/api/admin/breakers', 'POST', { key: 'form.contact', paused: true, reason: 'x' }))],
    ];
    setTestSession(null);
    for (const [name, run] of attempts) assert.equal((await run()).status, 401, `anônimo ${name}`);
    for (const user of [common, admin]) {
      setTestSession(user.id);
      for (const [name, run] of attempts) assert.equal((await run()).status, 403, `${user.role} ${name}`);
    }
    assert.equal(await isBreakerOpen('form.contact', { fresh: true }), false, 'nada foi pausado');
  });

  test('API: raiz sem SMS é recusado; resumo do aviso aceita administrador com SMS e recusa o comum', async () => {
    await loginRoot();
    process.env.ADMIN_MFA_REQUIRED = 'true';
    const blocked = await breakersRoute.GET();
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'ADMIN_MFA_REQUIRED');
    delete process.env.ADMIN_MFA_REQUIRED;

    setTestSession((await makeUser()).id);
    assert.equal((await summaryRoute.GET()).status, 403);
    await loginAdmin();
    await pause('form.contact', 'manutenção');
    const summary = await (await summaryRoute.GET()).json();
    assert.deepEqual(summary.paused.map((item: { key: string }) => item.key), ['form.contact']);
  });

  test('API: pausar exige motivo, essenciais são recusados no servidor e a auditoria é chamada sem dados pessoais', async () => {
    const root = await loginRoot();
    const post = (body: unknown) => breakersRoute.POST(json('/api/admin/breakers', 'POST', body));

    const noReason = await post({ key: 'form.contact', paused: true, reason: '   ' });
    assert.equal(noReason.status, 400);
    assert.equal((await noReason.json()).code, 'REASON_REQUIRED');
    assert.equal(await isBreakerOpen('form.contact', { fresh: true }), false);

    for (const key of ['lock.admin-mfa', 'lock.stripe-webhook', 'lock.login', 'lock.breakers']) {
      const locked = await post({ key, paused: true, reason: 'tentativa' });
      assert.equal(locked.status, 403, key);
      assert.equal((await locked.json()).code, 'BREAKER_LOCKED');
    }
    assert.equal((await post({ key: 'inexistente', paused: true, reason: 'x' })).status, 404);

    const audit = await captureAudit(async () => {
      assert.equal((await post({ key: 'form.contact', paused: true, reason: 'ataque de spam' })).status, 200);
      assert.equal((await post({ key: 'form.contact', paused: false })).status, 200);
    });
    assert.deepEqual(audit.map((record) => record.action), ['breaker.pause', 'breaker.resume']);
    assert.equal(audit[0].actorId, root.id);
    assert.equal(audit[0].reason, 'ataque de spam');
    assert.deepEqual(audit[0].targetIds, ['form.contact']);
    assert.equal(JSON.stringify(audit).includes('@'), false, 'a auditoria não pode ter e-mails');

    const list = await (await breakersRoute.GET()).json();
    assert.equal(list.storage, 'memory');
    assert.equal(list.breakers.find((item: { key: string }) => item.key === 'form.contact').paused, false);
    assert.equal(list.breakers.find((item: { key: string }) => item.key === 'lock.admin-mfa').essential, true);
  });

  test('essencial nunca abre, mesmo com um valor pausado guardado direto no armazenamento', async () => {
    await getBreakerStore().set('lock.admin-mfa', { paused: true, reason: 'x', byId: 'x', at: new Date().toISOString() });
    await getBreakerStore().set('lock.stripe-webhook', { paused: true, reason: 'x', byId: 'x', at: new Date().toISOString() });
    assert.equal((await checkBreaker('lock.admin-mfa', { fresh: true })).open, false);
    assert.equal((await checkBreaker('lock.stripe-webhook', { fresh: true })).open, false);
    assert.equal((await checkBreaker('chave-que-nao-existe', { fresh: true })).open, false);
  });

  // --- falha ao ler o estado --------------------------------------------------------------------------------------

  test('falha ao ler o estado: failOpen segue ativo e failClosed trata como pausado', async () => {
    setBreakerStoreForTests({ kind: 'memory', get: async () => { throw new Error('armazenamento fora'); }, set: async () => undefined });
    const open = await silenced(() => checkBreaker('form.contact', { fresh: true }));
    assert.deepEqual({ open: open.open, unreadable: open.unreadable }, { open: false, unreadable: true });
    const closed = await silenced(() => checkBreaker('email.access-granted', { fresh: true }));
    assert.deepEqual({ open: closed.open, unreadable: closed.unreadable }, { open: true, unreadable: true });

    // O fluxo de baixo risco segue; o envio em massa fica bloqueado (409) e ninguém muda de estado.
    const admin = await loginAdmin();
    await entry(1);
    const before = await snapshot();
    const proof = issueReleaseProof({ secret: SECRET, adminId: admin.id, templateHash: releaseTemplateHash() });
    const response = await silenced(() => release.POST(json('/api/admin/waitlist/release', 'POST', { limit: 1, proof })));
    assert.equal(response.status, 409);
    assert.equal(sink.messages.length, 0);
    assert.deepEqual(await snapshot(), before);
    const contact = await silenced(() => waitlistRoute.POST(json('/api/waitlist', 'POST', { email: 'ok@lista.example', name: 'Ok Ok', country: 'Brasil' })));
    assert.equal(contact.status, 200, 'cadastro na lista segue com o armazenamento fora (failOpen)');
  });

  test('falha ao gravar: a mudança é recusada com 503 e nada fica pela metade', async () => {
    await loginRoot();
    setBreakerStoreForTests({ kind: 'memory', get: async () => null, set: async () => { throw new Error('sem gravação'); } });
    const response = await silenced(() => breakersRoute.POST(json('/api/admin/breakers', 'POST', { key: 'form.contact', paused: true, reason: 'x' })));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'STORE_UNAVAILABLE');
    assert.equal(await isBreakerOpen('form.contact', { fresh: true }), false);
  });

  test('cache de rotina de até 15 s; a leitura direta (fresh) enxerga a mudança na hora', async () => {
    let reads = 0;
    let value: { paused: boolean; reason: string | null; byId: string | null; at: string | null } | null = null;
    setBreakerStoreForTests({ kind: 'memory', get: async () => { reads += 1; return value; }, set: async () => undefined });
    assert.equal(await isBreakerOpen('form.contact'), false);
    assert.equal(await isBreakerOpen('form.contact'), false);
    assert.equal(reads, 1, 'segunda leitura de rotina vem do cache');
    value = { paused: true, reason: 'x', byId: 'a', at: new Date().toISOString() };
    assert.equal(await isBreakerOpen('form.contact'), false, 'ainda dentro dos 15 s');
    assert.equal(await isBreakerOpen('form.contact', { fresh: true }), true, 'leitura direta vê a mudança');
  });

  // --- "Acesso liberado" ---------------------------------------------------------------------------------------------

  test('"Acesso liberado" pausado: liberação e reenvio devolvem 409, ninguém muda de estado; prévia, dryRun e teste seguem; o comprovante não habilita o disparo', async () => {
    const admin = await loginAdmin();
    await entry(1);
    await entry(2);
    const sent = await entry(3);
    await prisma.waitlistEntry.update({ where: { id: sent.id }, data: { status: 'INVITED', invitedAt: new Date() } });
    const before = await snapshot();

    // Um teste real, feito antes da pausa, gera um comprovante válido (o servidor ainda o recusa enquanto estiver pausado).
    const testResponse = await testRoute.POST(json('/api/admin/waitlist/release/test', 'POST', { to: 'qa@exemplo.com' }));
    assert.equal(testResponse.status, 200);
    const proof = (await testResponse.json()).proof as string;
    assert.ok(proof);
    sink.clear();

    assert.equal((await pause('email.access-granted', 'SMTP instável')).ok, true);

    for (const body of [{ limit: 2, proof }, { entryIds: [sent.id], limit: 1, proof }, { limit: 2 }]) {
      const response = await release.POST(json('/api/admin/waitlist/release', 'POST', body));
      assert.equal(response.status, 409, JSON.stringify(Object.keys(body)));
      const payload = await response.json();
      assert.equal(payload.code, 'BREAKER_OPEN');
      assert.ok(payload.error.length > 10);
    }
    assert.equal(sink.messages.length, 0, 'nenhum e-mail saiu');
    assert.deepEqual(await snapshot(), before, 'ninguém mudou de estado e nenhum convite foi criado');

    const dry = await release.POST(json('/api/admin/waitlist/release', 'POST', { dryRun: true, limit: 2, preview: 2 }));
    assert.equal(dry.status, 200);
    assert.equal((await dry.json()).eligible, 2);
    const preview = await testRoute.GET();
    assert.equal(preview.status, 200);
    const previewPayload = await preview.json();
    assert.equal(previewPayload.breaker.open, true);
    assert.equal(previewPayload.breaker.reason, 'SMTP instável');
    const again = await testRoute.POST(json('/api/admin/waitlist/release/test', 'POST', { to: 'qa2@exemplo.com' }));
    assert.equal(again.status, 200, 'o teste do e-mail segue funcionando');
    assert.equal(sink.messages.length, 1);
    assert.deepEqual(await snapshot(), before);
    void admin;

    // Religado, o mesmo comprovante volta a valer.
    await setBreakerState({ key: 'email.access-granted', paused: false, actorId: 'admin-teste' });
    const ok = await release.POST(json('/api/admin/waitlist/release', 'POST', { limit: 2, proof }));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).sent, 2);
  });

  test('a tela da liberação trata o disjuntor: avisa e desabilita "Enviar"', () => {
    const modal = read('components/admin/ReleaseAccessModal.tsx');
    assert.match(modal, /breakerPaused/);
    assert.match(modal, /disabled=\{target < 1 \|\| !proofValid \|\| breakerPaused\}/);
    assert.match(modal, /BREAKER_OPEN/);
  });

  // --- cadastros -----------------------------------------------------------------------------------------------------

  test('cadastro na lista de espera pausado: recusa com mensagem clara, não grava ninguém e segue funcionando depois', async () => {
    const body = { email: 'nova@lista.example', name: 'Pessoa Nova', country: 'Brasil' };
    await pause('signup.waitlist', 'abuso');
    const response = await waitlistRoute.POST(json('/api/waitlist', 'POST', body));
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.equal(payload.code, 'BREAKER_OPEN');
    assert.equal(await prisma.waitlistEntry.count(), 0);
    // Outros disjuntores não interferem.
    assert.equal(await isBreakerOpen('signup.account', { fresh: true }), false);
    await setBreakerState({ key: 'signup.waitlist', paused: false, actorId: 'admin-teste' });
    assert.equal((await waitlistRoute.POST(json('/api/waitlist', 'POST', body))).status, 200);
    assert.equal(await prisma.waitlistEntry.count(), 1);
  });

  test('cadastro de nova conta pausado: recusa a nova entrada, mas quem já tem conta continua entrando', async () => {
    const existing = await makeUser({ email: 'antigo@example.com', passwordHash: await hashPassword(STRONG), emailVerified: new Date() });
    await pause('signup.account', 'abuso');

    const captcha = createSimpleCaptcha();
    const [left, operator, right] = captcha.prompt.replace(' = ?', '').split(' ');
    const answer = operator === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
    const response = await registerRoute.POST(json('/api/auth/register', 'POST', { email: 'novo@example.com', password: STRONG, captchaToken: captcha.token, captchaAnswer: String(answer) }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BREAKER_OPEN');
    assert.equal(await prisma.user.count({ where: { email: 'novo@example.com' } }), 0);

    const provider = authOptions.providers.find((item) => item.id === 'credentials') as unknown as { options?: { authorize?: Function }; authorize?: Function };
    const authorize = provider.options?.authorize ?? provider.authorize;
    const logged = await authorize!({ email: 'antigo@example.com', password: STRONG }, {});
    assert.ok(logged, 'login de quem já tem conta funciona com cadastros pausados');
    assert.equal(logged.id, existing.id);
  });

  test('cadastro de conta de anunciante pausado também recusa, sem criar usuário', async () => {
    const adsRegister = await import('@/app/api/ads/auth/register/route');
    await pause('signup.account', 'abuso');
    const response = await adsRegister.POST(json('/api/ads/auth/register', 'POST', { firstName: 'Ana', lastName: 'Souza', email: 'ana@example.com', password: STRONG, phone: '+14075550100' }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BREAKER_OPEN');
    assert.equal(await prisma.user.count({ where: { email: 'ana@example.com' } }), 0);
  });

  // --- Fale conosco ----------------------------------------------------------------------------------------------------

  test('Fale conosco pausado: a mensagem continua gravada (SKIPPED), nenhum e-mail sai; religado, grava e envia', async () => {
    const captcha = createContactCaptcha();
    assert.ok(captcha);
    const [a, b] = captcha.question.split(' + ').map(Number);
    const body = { name: 'Maria', email: 'maria@example.com', message: 'Olá, gostaria de conversar com vocês.', website: '', captchaToken: captcha.token, captchaAnswer: String(a + b) };

    await pause('form.contact', 'spam');
    const response = await contactRoute.POST(json('/api/contact', 'POST', body));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).saved, true);
    assert.equal(sink.messages.length, 0);
    assert.equal((await prisma.formSubmission.findFirstOrThrow()).notifyStatus, 'SKIPPED');
    assert.equal((await contactRoute.GET(json('/api/contact', 'GET'))).status, 200, 'a pergunta do captcha segue carregando');

    await setBreakerState({ key: 'form.contact', paused: false, actorId: 'admin-teste' });
    const ok = await contactRoute.POST(json('/api/contact', 'POST', body));
    assert.equal(ok.status, 200);
    assert.equal(sink.messages.length, 1);
  });

  // --- e-mails automáticos de anúncio e pagamento -------------------------------------------------------------------------------

  test('moderação de anúncio pausada: o e-mail é pulado sem erro; ativa, o e-mail sai', async () => {
    const owner = await makeUser({ email: 'anunciante@example.com' });
    const banner = await makeBanner(null, owner.id, { headline: 'Promoção' });

    await pause('email.ad-moderation', 'ruído');
    await silenced(async () => { await sendAdModerationEmail(banner.id, 'APPROVED'); });
    assert.equal(sink.messages.length, 0);

    await setBreakerState({ key: 'email.ad-moderation', paused: false, actorId: 'admin-teste' });
    await sendAdModerationEmail(banner.id, 'APPROVED');
    assert.equal(sink.messages.length, 1);
  });

  test('alerta de pagamento pausado: o e-mail é pulado, o alerta não lança erro; ativo, os administradores recebem', async () => {
    await makeUser({ role: 'ADMIN', email: 'adm@example.com' });
    const payment = { bannerId: 'banner-x', reference: 'cs_test_x', amountCents: 5000, currency: 'usd' };

    await pause('email.payment-alert', 'ruído');
    await silenced(() => alertPaymentForDeletedCampaign(payment));
    assert.equal(sink.messages.length, 0);

    await setBreakerState({ key: 'email.payment-alert', paused: false, actorId: 'admin-teste' });
    await silenced(() => alertPaymentForDeletedCampaign(payment));
    assert.equal(sink.messages.length, 1);
  });

  test('a tela e o styleguide existem e usam o catálogo (sem hex solto na tela nova)', () => {
    for (const path of ['components/admin/BreakersSection.tsx', 'components/admin/BreakerCard.tsx', 'components/admin/BreakersBanner.tsx']) {
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(read(path)), false, `${path} tem cor solta`);
    }
    assert.match(read('app/styleguide/page.tsx'), /BreakerCard/);
    assert.match(read('components/app/workspaces/AdminWorkspace.tsx'), /features: <BreakersSection \/>/);
  });
});
