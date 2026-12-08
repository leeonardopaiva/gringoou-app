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
delete process.env.VERCEL_ENV;
delete process.env.ADMIN_MFA_REQUIRED;

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { setTestCookies } = await import('./support/next-headers-stub.mjs');
const release = await import('@/app/api/admin/waitlist/release/route');
const testRoute = await import('@/app/api/admin/waitlist/release/test/route');
const { issueReleaseProof, checkReleaseProof, getReleaseProofSecret, RELEASE_PROOF_TTL_MS } = await import('@/lib/release-proof');
const { releaseTemplateHash, hashReleaseMessage, renderReleaseSample } = await import('@/lib/release-email');
const { maskEmail } = await import('@/lib/mask-email');

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SECRET = process.env.NEXTAUTH_SECRET as string;

const call = (handler: (request: Request) => Promise<Response>, method: string, body?: unknown) =>
  handler(new Request('http://localhost/api/admin/waitlist/release', {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.7.7.7' },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }));
const postRelease = (body: unknown) => call(release.POST, 'POST', body);
const postTest = (body: unknown) => call(testRoute.POST, 'POST', body);
const getPreview = () => call(testRoute.GET as never, 'GET');

const entry = (n: number) => prisma.waitlistEntry.create({ data: { email: `fila${n}@lista.example`, name: `Pessoa ${n}`, country: 'Brasil' } });
const snapshot = async () => ({
  entries: (await prisma.waitlistEntry.findMany({ orderBy: { email: 'asc' }, select: { email: true, status: true, invitedAt: true, accessEmailSentAt: true } })),
  invites: await prisma.invite.count(),
});

const captureAudit = async (run: () => Promise<unknown>) => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { await run(); } finally { console.info = original; }
  return { lines, records: lines.flatMap((line) => { try { const parsed = JSON.parse(line); return parsed?.event === 'admin_audit' ? [parsed] : []; } catch { return []; } }) };
};

describe('liberação por lote: comprovante do teste do e-mail (banco local e SMTP de mentira)', () => {
  before(async () => { await wipeAll(); });
  beforeEach(async () => {
    await wipeAll();
    sink.clear();
    setTestSession(null);
    setTestCookies({});
    delete process.env.ADMIN_MFA_REQUIRED;
    process.env.NEXTAUTH_SECRET = SECRET;
    delete process.env.VERCEL_ENV;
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

  test('anônimo 401, usuário comum e moderador 403, nas duas rotas (prévia, teste e liberação)', async () => {
    const common = await makeUser();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const attempts: Array<[string, () => Promise<Response>]> = [
      ['GET prévia', () => getPreview()],
      ['POST teste', () => postTest({ to: 'a@b.co' })],
      ['POST liberação', () => postRelease({ limit: 1 })],
      ['POST dryRun', () => postRelease({ dryRun: true, limit: 1 })],
    ];
    setTestSession(null);
    for (const [name, run] of attempts) assert.equal((await run()).status, 401, `anônimo em ${name}`);
    for (const user of [common, moderator]) {
      setTestSession(user.id);
      for (const [name, run] of attempts) assert.equal((await run()).status, 403, `${user.role} em ${name}`);
    }
    assert.equal(sink.messages.length, 0);
  });

  test('administrador sem a confirmação por SMS não usa o teste nem a liberação', async () => {
    await loginAdmin();
    process.env.ADMIN_MFA_REQUIRED = 'true';
    for (const run of [() => getPreview(), () => postTest({ to: 'a@b.co' }), () => postRelease({ limit: 1 })]) {
      const response = await run();
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'ADMIN_MFA_REQUIRED');
    }
    assert.equal(sink.messages.length, 0);
  });

  test('liberação sem comprovante: 403, nada enviado e ninguém muda de estado', async () => {
    await loginAdmin();
    await entry(1);
    await entry(2);
    const before = await snapshot();
    const response = await postRelease({ limit: 2 });
    assert.equal(response.status, 403);
    assert.equal(sink.messages.length, 0);
    assert.deepEqual(await snapshot(), before);
  });

  test('reenvio por linha sem comprovante: 403 e nada enviado', async () => {
    await loginAdmin();
    const one = await entry(1);
    await prisma.waitlistEntry.update({ where: { id: one.id }, data: { status: 'INVITED', invitedAt: new Date() } });
    const before = await snapshot();
    const response = await postRelease({ entryIds: [one.id], limit: 1 });
    assert.equal(response.status, 403);
    assert.equal(sink.messages.length, 0);
    assert.deepEqual(await snapshot(), before);
  });

  test('dryRun segue sem comprovante, devolve só e-mails mascarados e não altera ninguém', async () => {
    await loginAdmin();
    await entry(1);
    await entry(2);
    await entry(3);
    const before = await snapshot();
    const response = await postRelease({ dryRun: true, limit: 2, preview: 2 });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.eligible, 3);
    assert.deepEqual(payload.previewEmails, ['f***@lista.example', 'f***@lista.example']);
    assert.equal(JSON.stringify(payload).includes('fila1@'), false);
    assert.deepEqual(await snapshot(), before);
    assert.equal(sink.messages.length, 0);
  });

  test('comprovante expirado, de outro administrador, com e-mail alterado ou adulterado: 403', async () => {
    const admin = await loginAdmin();
    const other = await makeUser({ role: 'ADMIN' });
    await entry(1);
    const hash = releaseTemplateHash();
    const now = Date.now();
    const bad: Record<string, string> = {
      expirado: issueReleaseProof({ secret: SECRET, adminId: admin.id, templateHash: hash, now: now - RELEASE_PROOF_TTL_MS - 60_000 }),
      'de outro administrador': issueReleaseProof({ secret: SECRET, adminId: other.id, templateHash: hash }),
      'e-mail alterado': issueReleaseProof({ secret: SECRET, adminId: admin.id, templateHash: hashReleaseMessage({ ...renderReleaseSample(), text: 'texto diferente' }) }),
      'assinatura adulterada': `${issueReleaseProof({ secret: SECRET, adminId: admin.id, templateHash: hash }).split('.')[0]}.AAAA`,
      'assinado com outro segredo': issueReleaseProof({ secret: 'outro-segredo', adminId: admin.id, templateHash: hash }),
      lixo: 'nao-e-um-comprovante',
    };
    const before = await snapshot();
    for (const [name, proof] of Object.entries(bad)) {
      const response = await postRelease({ limit: 1, proof });
      assert.equal(response.status, 403, name);
      const reenvio = await postRelease({ entryIds: ['qualquer'], limit: 1, proof });
      assert.equal(reenvio.status, 403, `reenvio ${name}`);
    }
    assert.equal(sink.messages.length, 0);
    assert.deepEqual(await snapshot(), before);
  });

  test('teste enviado de verdade: e-mail [TESTE] só para o destinatário, comprovante válido e nenhum usuário muda', async () => {
    const admin = await loginAdmin();
    await entry(1);
    await entry(2);
    const before = await snapshot();
    const audit = await captureAudit(async () => {
      const response = await postTest({ to: '  Meu.Teste@Exemplo.com ' });
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(payload.sent, true);
      assert.equal(payload.mode, 'smtp');
      assert.equal(payload.to, 'meu.teste@exemplo.com');
      assert.equal(checkReleaseProof({ proof: payload.proof, secret: SECRET, adminId: admin.id, templateHash: releaseTemplateHash() }).ok, true);
    });
    assert.equal(sink.messages.length, 1);
    assert.deepEqual(sink.messages[0].to, ['meu.teste@exemplo.com']);
    assert.match(sink.messages[0].data, /Subject: \[TESTE\] Seu acesso ao Gringoou foi liberado/);
    assert.deepEqual(await snapshot(), before);
    // Auditoria do teste: quem, ação e resultado, sem e-mails.
    assert.equal(audit.records.length, 1);
    assert.equal(audit.records[0].action, 'waitlist.release.test');
    assert.equal(audit.records[0].actorId, admin.id);
    assert.equal(audit.records[0].meta.sent, true);
    assert.equal(audit.lines.join('\n').includes('exemplo.com'), false);
  });

  test('com comprovante válido a liberação segue, avisa a auditoria (sem e-mails) e o reenvio também', async () => {
    const admin = await loginAdmin();
    await entry(1);
    await entry(2);
    await entry(3);
    const proof = (await (await postTest({ to: 'qa@exemplo.com' })).json()).proof as string;
    sink.clear();

    const batch = await captureAudit(async () => {
      const response = await postRelease({ limit: 2, country: 'Brasil', proof });
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(payload.sent, 2);
      assert.equal(payload.remainingPending, 1);
    });
    assert.equal(sink.messages.length, 2);
    assert.deepEqual(sink.messages.map((message) => message.to[0]).sort(), ['fila1@lista.example', 'fila2@lista.example']);
    assert.equal(batch.records.length, 1);
    assert.equal(batch.records[0].action, 'waitlist.release');
    assert.equal(batch.records[0].actorId, admin.id);
    assert.deepEqual(batch.records[0].meta, { country: 'Brasil', requested: 2, sent: 2, failed: 0, skipped: 0 });
    assert.equal(batch.lines.join('\n').includes('lista.example'), false);

    // O reenvio por linha passa pela mesma trava e também é auditado.
    const invited = await prisma.waitlistEntry.findFirstOrThrow({ where: { email: 'fila1@lista.example' } });
    const again = await captureAudit(async () => {
      assert.equal((await postRelease({ entryIds: [invited.id], limit: 1 })).status, 403);
      assert.equal((await postRelease({ entryIds: [invited.id], limit: 1, proof })).status, 200);
    });
    assert.equal(again.records.length, 1);
    assert.equal(again.records[0].action, 'waitlist.resend');
  });

  test('destinatário do teste inválido, com quebra de linha ou mais de um endereço: recusado sem enviar', async () => {
    await loginAdmin();
    for (const to of ['nao-e-email', 'a@b.com\nBcc: x@y.com', 'a@b.com\r\nBcc: x@y.com', 'a@b.com,c@d.com', 'a@b.com c@d.com', '', 42]) {
      const response = await postTest({ to });
      assert.equal(response.status, 400, JSON.stringify(to));
    }
    assert.equal((await postTest('{{')).status, 400);
    assert.equal(sink.messages.length, 0);
  });

  test('em produção sem NEXTAUTH_SECRET: teste e liberação falham fechado (503) e nada é enviado', async () => {
    await loginAdmin();
    await entry(1);
    delete process.env.NEXTAUTH_SECRET;
    process.env.VERCEL_ENV = 'production';
    assert.equal(getReleaseProofSecret(), null);
    assert.equal((await postTest({ to: 'qa@exemplo.com' })).status, 503);
    assert.equal((await postRelease({ limit: 1, proof: 'x' })).status, 503);
    assert.equal(sink.messages.length, 0);
    assert.equal((await prisma.waitlistEntry.findFirstOrThrow()).status, 'PENDING');
  });

  test('limite de 20 testes por hora por administrador', async () => {
    await loginAdmin();
    const statuses: number[] = [];
    for (let index = 0; index < 21; index += 1) statuses.push((await postTest({ to: `qa${index}@exemplo.com` })).status);
    assert.equal(statuses.slice(0, 20).every((status) => status === 200), true);
    assert.equal(statuses[20], 429);
  });

  test('o hash só muda quando o texto do e-mail muda', () => {
    assert.equal(releaseTemplateHash(), releaseTemplateHash());
    const message = renderReleaseSample();
    assert.notEqual(hashReleaseMessage(message), hashReleaseMessage({ ...message, html: `${message.html} ` }));
    assert.notEqual(hashReleaseMessage(message), hashReleaseMessage({ ...message, subject: 'outro assunto' }));
  });

  test('e-mails mascarados', () => {
    assert.equal(maskEmail('maria@gmail.com'), 'm***@gmail.com');
    assert.equal(maskEmail('sem-arroba'), '***');
  });

  test('a tela: confirmar só habilita com comprovante, prévia sem scripts e reenvio sem chamada direta', () => {
    const modal = read('components/admin/ReleaseAccessModal.tsx');
    assert.match(modal, /disabled=\{target < 1 \|\| !proofValid\}/);
    assert.match(modal, /proof\.templateHash === template\.templateHash/);
    assert.match(modal, /if \(runningRef\.current \|\| target < 1 \|\| !proofValid \|\| !proof\) return;/);
    const panel = read('components/admin/ReleaseReviewPanel.tsx');
    assert.match(panel, /sandbox=""/);
    assert.doesNotMatch(panel, /allow-scripts|allow-same-origin/);
    assert.doesNotMatch(read('components/admin/InvitesSection.tsx'), /entryIds: \[entryId\]/);
    assert.match(read('app/api/admin/waitlist/release/route.ts'), /if \(!input\.dryRun\) \{\s*\/\/[^\n]*\n\s*const proof = checkReleaseProof/);
  });
});
