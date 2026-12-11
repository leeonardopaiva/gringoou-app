import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

// SMTP "de mentira" local: o envio real roda, mas nada sai da máquina. Nos testes de falha o sink é fechado
// (conexão recusada) e reaberto na mesma porta quando o envio precisa voltar a funcionar.
const { startSmtpSink } = await import('./support/smtp-sink.ts');
let sink = await startSmtpSink();
const SMTP_PORT = sink.port;

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.EMAIL_SERVER_HOST = '127.0.0.1';
process.env.EMAIL_SERVER_PORT = String(SMTP_PORT);
process.env.EMAIL_SERVER_USER = 'teste';
process.env.EMAIL_SERVER_PASSWORD = 'teste';
process.env.EMAIL_FROM = 'Gringoou <noreply@gringoou.test>';
process.env.PRIVATE_BETA_ENABLED = 'false';
delete process.env.VERCEL_ENV;
delete process.env.ADMIN_MFA_REQUIRED;
delete process.env.CONTACT_EMAIL;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { setTestCookies } = await import('./support/next-headers-stub.mjs');
const waitlistRoute = await import('@/app/api/waitlist/route');
const contactRoute = await import('@/app/api/contact/route');
const listRoute = await import('@/app/api/admin/form-submissions/route');
const detailRoute = await import('@/app/api/admin/form-submissions/[id]/route');
const resendRoute = await import('@/app/api/admin/form-submissions/[id]/resend/route');
const exportRoute = await import('@/app/api/admin/form-submissions/export/route');
const summaryRoute = await import('@/app/api/admin/form-submissions/summary/route');
const adminWaitlistRoute = await import('@/app/api/admin/waitlist/route');
const { createContactCaptcha } = await import('@/lib/contact-captcha');
const { setBreakerState, setBreakerStoreForTests } = await import('@/lib/breakers');
const { clampPayload, hashIp } = await import('@/lib/form-submission');
const { buildContactEmail } = await import('@/lib/contact-email');

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

let ipCounter = 0;
const nextIp = () => `10.60.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

const postWaitlist = (body: unknown, headers: Record<string, string> = {}) =>
  waitlistRoute.POST(new Request('http://localhost/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp(), ...headers }, body: JSON.stringify(body) }));

const postContact = (fields: Record<string, unknown> = {}) => {
  const captcha = createContactCaptcha()!;
  const [a, b] = captcha.question.split(' + ').map(Number);
  return contactRoute.POST(new Request('http://localhost/api/contact', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp() },
    body: JSON.stringify({ name: 'Ana Souza', email: 'ana@exemplo.com', message: 'Olá, gostaria de saber mais.', captchaToken: captcha.token, captchaAnswer: String(a + b), ...fields }),
  }));
};

const silenced = async <T,>(run: () => Promise<T>) => {
  const original = console.error;
  console.error = () => undefined;
  try { return await run(); } finally { console.error = original; }
};

const adminRequest = (path: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.9.9' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const captureAudit = async (run: () => Promise<unknown>) => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { await run(); } finally { console.info = original; }
  return lines.flatMap((line) => { try { const parsed = JSON.parse(line); return parsed?.event === 'admin_audit' ? [{ line, ...parsed }] : []; } catch { return []; } });
};

describe('formulários: gravar antes de avisar, origem e rastreio (banco local e SMTP de mentira)', () => {
  before(async () => { await wipeAll(); });
  beforeEach(async () => {
    await wipeAll();
    sink.clear();
    setBreakerStoreForTests(null);
    setTestSession(null);
    setTestCookies({});
    delete process.env.ADMIN_MFA_REQUIRED;
    delete process.env.CONTACT_EMAIL;
    process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
  });
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
    await sink.close();
  });

  const loginAdmin = async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    setTestSession(admin.id);
    return admin;
  };

  // --- lista de espera: origem e duplicadas ------------------------------------------------------------------------

  test('lista de espera grava a submissão com a origem e o selo de privacidade (IP só em hash)', async () => {
    const ua = 'U'.repeat(500);
    const response = await postWaitlist({ email: 'Maria@Lista.example', name: 'Maria Lima', country: 'Brasil', source: 'community' }, { 'x-forwarded-for': '203.0.113.7', 'user-agent': ua, referer: 'http://localhost/landing/community?utm_source=ig&utm_medium=bio&segredo=1' });
    assert.equal(response.status, 200);

    const entry = await prisma.waitlistEntry.findUniqueOrThrow({ where: { email: 'maria@lista.example' } });
    assert.deepEqual(entry.sources, ['community']);
    const [submission] = await prisma.formSubmission.findMany();
    assert.equal(submission.formKey, 'waitlist_community');
    assert.equal(submission.source, 'community');
    assert.equal(submission.email, 'maria@lista.example');
    assert.equal(submission.waitlistEntryId, entry.id);
    assert.equal(submission.status, 'NEW');
    assert.equal(submission.notifyStatus, 'SKIPPED');
    assert.deepEqual(submission.payload, { name: 'Maria Lima', country: 'Brasil' });
    assert.equal(submission.ipHash, hashIp('203.0.113.7'));
    assert.doesNotMatch(JSON.stringify(submission), /203\.0\.113\.7/);
    assert.equal((submission.userAgent ?? '').length, 200);
    assert.equal(submission.referrer, 'http://localhost/landing/community');
    assert.deepEqual(submission.utm, { utm_source: 'ig', utm_medium: 'bio' });
    assert.doesNotMatch(JSON.stringify(submission), /segredo/);
  });

  test('origem fora da lista permitida é descartada sem erro; sem origem vira "waitlist"', async () => {
    for (const source of ['hacker', '<script>', 'COMMUNITY', 42, null]) {
      const response = await postWaitlist({ email: `x${String(source).length}@lista.example`, name: 'Pessoa Teste', country: 'Brasil', source });
      assert.equal(response.status, 200, `source=${String(source)}`);
    }
    const entries = await prisma.waitlistEntry.findMany();
    assert.equal(entries.length >= 3, true);
    for (const entry of entries) assert.deepEqual(entry.sources, []);
    assert.deepEqual([...new Set((await prisma.formSubmission.findMany()).map((item) => item.formKey))], ['waitlist']);
    assert.equal((await prisma.formSubmission.findMany()).every((item) => item.source === null), true);
  });

  test('o mesmo e-mail voltando NUNCA é descartado: nova linha no registro e a lista acumula as origens', async () => {
    await postWaitlist({ email: 'dupla@lista.example', name: 'Dupla Teste', country: 'Brasil', source: 'community' });
    await postWaitlist({ email: 'dupla@lista.example', name: 'Dupla Teste', country: 'Brasil', source: 'business' });
    await postWaitlist({ email: 'dupla@lista.example', name: 'Dupla Teste', country: 'Brasil', source: 'business' });
    await postWaitlist({ email: 'dupla@lista.example', name: 'Dupla Teste', country: 'Brasil' });

    const entries = await prisma.waitlistEntry.findMany();
    assert.equal(entries.length, 1);
    assert.deepEqual([...entries[0].sources].sort(), ['business', 'community']);
    assert.equal(entries[0].status, 'PENDING');
    const submissions = await prisma.formSubmission.findMany({ orderBy: { createdAt: 'asc' } });
    assert.deepEqual(submissions.map((item) => item.formKey), ['waitlist_community', 'waitlist_business', 'waitlist_business', 'waitlist']);
    assert.equal(submissions.every((item) => item.waitlistEntryId === entries[0].id), true);
  });

  test('entrada antiga (sem origem, sem nome) é completada e ganha a origem', async () => {
    await prisma.waitlistEntry.create({ data: { email: 'antiga@lista.example' } });
    await postWaitlist({ email: 'antiga@lista.example', name: 'Pessoa Antiga', country: 'Portugal', source: 'business' });
    const entry = await prisma.waitlistEntry.findUniqueOrThrow({ where: { email: 'antiga@lista.example' } });
    assert.equal(entry.name, 'Pessoa Antiga');
    assert.equal(entry.country, 'Portugal');
    assert.deepEqual(entry.sources, ['business']);
  });

  test('honeypot preenchido não grava nada; disjuntor da lista pausado segue bloqueando a entrada', async () => {
    const bot = await postWaitlist({ email: 'bot@lista.example', name: 'Robô Teste', country: 'Brasil', website: 'http://spam.example' });
    assert.equal(bot.status, 400);
    assert.equal(await prisma.waitlistEntry.count(), 0);
    assert.equal(await prisma.formSubmission.count(), 0);

    const paused = await setBreakerState({ key: 'signup.waitlist', paused: true, reason: 'abuso', actorId: 'teste' });
    assert.equal(paused.ok, true);
    const blocked = await postWaitlist({ email: 'bloqueado@lista.example', name: 'Pessoa Teste', country: 'Brasil', source: 'community' });
    assert.equal(blocked.status, 503);
    assert.equal(await prisma.waitlistEntry.count(), 0);
    assert.equal(await prisma.formSubmission.count(), 0);
  });

  test('gravação falhando: a lista de espera responde erro claro (nunca sucesso) e nada fica pela metade', async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE "FormSubmission" RENAME TO "FormSubmission_fora"');
    try {
      const response = await silenced(() => postWaitlist({ email: 'falha@lista.example', name: 'Pessoa Teste', country: 'Brasil', source: 'community' }));
      assert.equal(response.status, 500);
      const body = await response.json();
      assert.equal(body.ok, undefined);
      assert.match(body.error, /Não foi possível salvar/);
      assert.equal(await prisma.waitlistEntry.count(), 0, 'a transação desfez a entrada');
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "FormSubmission_fora" RENAME TO "FormSubmission"');
    }
  });

  // --- Fale conosco: gravar antes do e-mail -----------------------------------------------------------------------

  test('Fale conosco grava e avisa: submissão SENT e um e-mail no sink', async () => {
    const response = await postContact();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
    const [submission] = await prisma.formSubmission.findMany();
    assert.equal(submission.formKey, 'contact');
    assert.equal(submission.notifyStatus, 'SENT');
    assert.ok(submission.notifiedAt);
    assert.deepEqual(submission.payload, { name: 'Ana Souza', message: 'Olá, gostaria de saber mais.' });
    assert.equal(sink.messages.length, 1);
  });

  test('com o SMTP falhando a mensagem já está gravada: notifyStatus FAILED, usuário recebe a confirmação correta e o admin reenvia', async () => {
    await sink.close();
    try {
      const response = await silenced(() => postContact({ message: 'Preciso de ajuda com a minha conta.' }));
      assert.equal(response.status, 200);
      assert.equal((await response.json()).saved, true);
      const [submission] = await prisma.formSubmission.findMany();
      assert.equal(submission.notifyStatus, 'FAILED');
      assert.ok(submission.notifyError);
      assert.doesNotMatch(submission.notifyError ?? '', /ana@exemplo\.com/);
      assert.equal(submission.status, 'NEW');

      // Admin vê a falha e reenvia quando o SMTP volta.
      await loginAdmin();
      const list = await (await listRoute.GET(adminRequest('/api/admin/form-submissions?notifyFailed=1'))).json();
      assert.equal(list.total, 1);
      assert.equal(list.failedCount, 1);

      sink = await startSmtpSink(SMTP_PORT);
      const resent = await resendRoute.POST(adminRequest(`/api/admin/form-submissions/${submission.id}/resend`, 'POST'), ctx(submission.id));
      assert.equal(resent.status, 200);
      assert.equal((await prisma.formSubmission.findUniqueOrThrow({ where: { id: submission.id } })).notifyStatus, 'SENT');
      assert.equal(sink.messages.length, 1);
    } finally {
      if (sink.port !== SMTP_PORT) sink = await startSmtpSink(SMTP_PORT);
    }
  });

  test('gravação falhando no Fale conosco: erro claro, nenhum e-mail e nunca sucesso', async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE "FormSubmission" RENAME TO "FormSubmission_fora"');
    try {
      const response = await silenced(() => postContact());
      assert.equal(response.status, 500);
      const body = await response.json();
      assert.notEqual(body.ok, true);
      assert.match(body.error, /Não foi possível registrar/);
      assert.equal(sink.messages.length, 0);
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "FormSubmission_fora" RENAME TO "FormSubmission"');
    }
  });

  test('Fale conosco pausado continua GRAVANDO e só suprime o e-mail (SKIPPED), com sucesso honesto', async () => {
    const paused = await setBreakerState({ key: 'form.contact', paused: true, reason: 'manutenção do e-mail', actorId: 'teste' });
    assert.equal(paused.ok, true);
    const response = await postContact({ message: 'Mensagem durante a pausa.' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).saved, true);
    const [submission] = await prisma.formSubmission.findMany();
    assert.equal(submission.notifyStatus, 'SKIPPED');
    assert.equal(submission.status, 'NEW');
    assert.equal(sink.messages.length, 0);
  });

  test('resposta errada do captcha e campos inválidos não gravam nada', async () => {
    assert.equal((await postContact({ captchaAnswer: '999' })).status, 400);
    assert.equal((await postContact({ message: 'oi' })).status, 400);
    assert.equal(await prisma.formSubmission.count(), 0);
  });

  // --- permissões do painel ----------------------------------------------------------------------------------------

  test('anônimo 401, usuário comum e moderador 403 e administrador sem SMS 403, em todas as rotas', async () => {
    const submission = await prisma.formSubmission.create({ data: { formKey: 'contact', email: 'a@b.co', payload: { name: 'A', message: 'oi tudo bem' }, notifyStatus: 'FAILED' } });
    const attempts: Array<[string, () => Promise<Response>]> = [
      ['lista', () => listRoute.GET(adminRequest('/api/admin/form-submissions'))],
      ['detalhe', () => detailRoute.GET(adminRequest(`/api/admin/form-submissions/${submission.id}`), ctx(submission.id))],
      ['status', () => detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${submission.id}`, 'PATCH', { status: 'HANDLED' }), ctx(submission.id))],
      ['reenvio', () => resendRoute.POST(adminRequest(`/api/admin/form-submissions/${submission.id}/resend`, 'POST'), ctx(submission.id))],
      ['exportar', () => exportRoute.GET(adminRequest('/api/admin/form-submissions/export'))],
      ['contador', () => summaryRoute.GET()],
      ['lista de espera', () => adminWaitlistRoute.GET(adminRequest('/api/admin/waitlist'))],
    ];
    for (const [name, run] of attempts) assert.equal((await run()).status, 401, `anônimo: ${name}`);

    const common = await makeUser();
    setTestSession(common.id);
    for (const [name, run] of attempts) assert.equal((await run()).status, 403, `comum: ${name}`);

    const moderator = await makeUser({ role: 'MODERATOR' });
    setTestSession(moderator.id);
    for (const [name, run] of attempts) assert.equal((await run()).status, 403, `moderador: ${name}`);

    await loginAdmin();
    process.env.ADMIN_MFA_REQUIRED = 'true';
    for (const [name, run] of attempts) {
      const response = await run();
      assert.equal(response.status, 403, `admin sem SMS: ${name}`);
      assert.equal((await response.json()).code, 'ADMIN_MFA_REQUIRED');
    }
    assert.equal((await prisma.formSubmission.findUniqueOrThrow({ where: { id: submission.id } })).status, 'NEW', 'nada mudou');
  });

  // --- caixa de entrada: filtros, tratamento, auditoria e CSV -------------------------------------------------------

  test('caixa de entrada: filtros, contador de novas, tratamento com quem/quando e auditoria sem dados pessoais', async () => {
    const admin = await loginAdmin();
    await postWaitlist({ email: 'com@lista.example', name: 'Comunidade Um', country: 'Brasil', source: 'community' });
    await postWaitlist({ email: 'emp@lista.example', name: 'Empresa Um', country: 'Brasil', source: 'business' });
    await postContact({ email: 'contato@exemplo.com' });

    const all = await (await listRoute.GET(adminRequest('/api/admin/form-submissions'))).json();
    assert.equal(all.total, 3);
    assert.equal(all.newCount, 3);
    const byForm = await (await listRoute.GET(adminRequest('/api/admin/form-submissions?form=waitlist_business'))).json();
    assert.deepEqual(byForm.submissions.map((item: { email: string }) => item.email), ['emp@lista.example']);
    const bySource = await (await listRoute.GET(adminRequest('/api/admin/form-submissions?source=community'))).json();
    assert.equal(bySource.total, 1);
    const bySearch = await (await listRoute.GET(adminRequest('/api/admin/form-submissions?q=CONTATO@'))).json();
    assert.equal(bySearch.total, 1);
    const future = await (await listRoute.GET(adminRequest('/api/admin/form-submissions?from=2999-01-01'))).json();
    assert.equal(future.total, 0);

    const target = all.submissions.find((item: { formKey: string }) => item.formKey === 'contact');
    const records = await captureAudit(async () => {
      assert.equal((await detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${target.id}`, 'PATCH', { status: 'HANDLED' }), ctx(target.id))).status, 200);
      assert.equal((await detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${target.id}`, 'PATCH', { note: 'Respondi por e-mail.' }), ctx(target.id))).status, 200);
    });
    assert.deepEqual(records.map((item) => item.action), ['form_submission.status', 'form_submission.note']);
    for (const record of records) {
      assert.deepEqual(record.targetIds, [target.id]);
      assert.doesNotMatch(record.line, /contato@exemplo|Respondi|Ana Souza/);
    }

    const detail = (await (await detailRoute.GET(adminRequest(`/api/admin/form-submissions/${target.id}`), ctx(target.id))).json()).submission;
    assert.equal(detail.status, 'HANDLED');
    assert.equal(detail.note, 'Respondi por e-mail.');
    assert.ok(detail.handledAt);
    assert.equal(detail.handledByName, admin.name ?? admin.email);
    assert.equal('ipHash' in detail, false, 'o hash do IP não sai do servidor');

    assert.equal((await (await summaryRoute.GET()).json()).newCount, 2);
    assert.equal((await detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${target.id}`, 'PATCH', { status: 'NEW' }), ctx(target.id))).status, 200);
    assert.equal((await prisma.formSubmission.findUniqueOrThrow({ where: { id: target.id } })).handledById, null);
    assert.equal((await detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${target.id}`, 'PATCH', { status: 'APAGAR' }), ctx(target.id))).status, 400);
    assert.equal((await detailRoute.PATCH(adminRequest(`/api/admin/form-submissions/${target.id}`, 'PATCH', { note: 'x'.repeat(1001) }), ctx(target.id))).status, 400);
    assert.equal(await prisma.formSubmission.count(), 3, 'nada é apagado pelo painel');
  });

  test('lista de espera do admin: contagens e filtro por origem, incluindo "origem não registrada"', async () => {
    await loginAdmin();
    await prisma.waitlistEntry.create({ data: { email: 'velha@lista.example', name: 'Antiga', country: 'Brasil' } });
    await postWaitlist({ email: 'c@lista.example', name: 'Com Munidade', country: 'Brasil', source: 'community' });
    await postWaitlist({ email: 'e@lista.example', name: 'Em Presa', country: 'Brasil', source: 'business' });
    await postWaitlist({ email: 'e@lista.example', name: 'Em Presa', country: 'Brasil', source: 'community' });

    const get = async (query: string) => (await adminWaitlistRoute.GET(adminRequest(`/api/admin/waitlist${query}`))).json();
    const everyone = await get('');
    assert.deepEqual(everyone.sourceCounts, { all: 3, community: 2, business: 1, none: 1 });
    assert.equal((await get('?source=community')).total, 2);
    assert.equal((await get('?source=business')).total, 1);
    const none = await get('?source=__none__');
    assert.deepEqual(none.entries.map((entry: { email: string }) => entry.email), ['velha@lista.example']);
    assert.deepEqual(none.entries[0].sources, []);
    const combined = await get('?source=community&country=Brasil&status=PENDING&q=lista');
    assert.equal(combined.total, 2);
  });

  test('CSV: só admin, auditado, com proteção contra injeção de fórmula (= + - @)', async () => {
    await loginAdmin();
    await prisma.formSubmission.create({ data: { formKey: 'contact', email: '=cmd@x.co', payload: { name: '+SUM(1)', message: '@alvo\n-1+1' }, notifyStatus: 'SKIPPED' } });
    let response!: Response;
    const records = await captureAudit(async () => { response = await exportRoute.GET(adminRequest('/api/admin/form-submissions/export')); });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/csv/);
    const csv = await response.text();
    assert.match(csv, /'\+SUM\(1\)/);
    assert.match(csv, /"'@alvo\n-1\+1"/);
    assert.match(csv, /'=cmd@x\.co/);
    assert.equal(/(^|;)[=+@]/.test(csv.split('\r\n')[1] ?? ''), false);
    assert.deepEqual(records.map((item) => item.action), ['form_submission.export']);
    assert.doesNotMatch(records[0].line, /cmd@x\.co|SUM/);
  });

  // --- conteúdo escapado, limites, privacidade e migration ---------------------------------------------------------

  test('conteúdo do visitante é escapado: e-mail em HTML e tela sem HTML bruto', () => {
    const html = buildContactEmail({ name: '<img src=x onerror=1>', email: 'a@b.co', message: '<script>alert(1)</script>' }).html;
    assert.doesNotMatch(html, /<script>|<img src=x/);
    assert.match(html, /&lt;script&gt;/);
    const screen = read('components/admin/FormSubmissionsSection.tsx');
    assert.equal(/dangerouslySetInnerHTML|innerHTML/.test(screen), false);
  });

  test('payload tem limite de tamanho e o IP nunca é guardado puro', () => {
    const clamped = clampPayload({ a: 'x'.repeat(5000), b: 'y'.repeat(5000), c: 'z'.repeat(5000), d: 7, e: true });
    assert.ok(Buffer.byteLength(JSON.stringify(clamped)) <= 8000);
    assert.equal(clamped.d, 7);
    assert.equal(hashIp('unknown'), null);
    assert.notEqual(hashIp('1.2.3.4'), '1.2.3.4');
    assert.equal(hashIp('1.2.3.4'), hashIp('1.2.3.4'));
  });

  test('componentes novos sem hex solto e migration só aditiva (sem DROP, DELETE, UPDATE nem ALTER destrutivo)', () => {
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(read('components/admin/FormSubmissionsSection.tsx')), false);
    const folder = readdirSync(new URL('../../prisma/migrations', import.meta.url)).find((name) => name.includes('form_submissions_and_waitlist_sources'));
    assert.ok(folder);
    const sql = read(`prisma/migrations/${folder}/migration.sql`);
    assert.equal(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME)\b/i.test(sql), false);
    assert.equal(/ALTER\s+COLUMN/i.test(sql), false);
    for (const alter of sql.match(/ALTER TABLE[^;]*;/gi) ?? []) assert.match(alter, /ADD COLUMN/i);
  });
});
