import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.ROOT_ADMIN_EMAILS = 'raiz@example.com';
process.env.ADMIN_EMAILS = 'raiz@example.com';
for (const name of ['VERCEL_ENV', 'ADMIN_MFA_REQUIRED', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const modelRoute = await import('@/app/api/admin/email-model/route');
const templatesRoute = await import('@/app/api/admin/email-templates/route');
const { EMAIL_MODEL_KEYS, EMAIL_MODELS, escapeEmailHtml, isEmailModel, renderEmailLayout } = await import('@/lib/email-layout');
const { clearEmailModelCache, getEmailModel, setEmailModel } = await import('@/lib/email-model');
const { EMAIL_TEMPLATES } = await import('@/lib/email-templates');
const { buildPasswordResetEmailHtml, buildMagicLinkEmailHtml } = await import('@/lib/email-auth');
const { releaseTemplateHash } = await import('@/lib/release-email');

let ip = 0;
const req = (method: string, body?: unknown) =>
  new Request('http://localhost/api/admin/email-model', {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.50.0.${++ip % 250}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('layout e modelos de e-mail', () => {
  test('todo e-mail do catálogo usa o layout nos dois modelos, com a logo do modelo e o rodapé da marca', () => {
    for (const template of EMAIL_TEMPLATES) {
      for (const model of EMAIL_MODEL_KEYS) {
        const { html } = template.render(model);
        assert.ok(html.includes(EMAIL_MODELS[model].logo.file), `${template.id}/${model}: logo`);
        assert.ok(html.includes('footer-brand.png'), `${template.id}/${model}: rodapé`);
        assert.ok(html.includes('#f5f6f8'), `${template.id}/${model}: fundo`);
        for (const other of EMAIL_MODEL_KEYS) if (other !== model) assert.ok(!html.includes(EMAIL_MODELS[other].logo.file), `${template.id}/${model}: logo de outro modelo`);
      }
    }
  });
  test('sem modelo explícito vale o padrão; valor desconhecido nunca é aceito', () => {
    assert.ok(EMAIL_TEMPLATES[0].render().html.includes(EMAIL_MODELS.default.logo.file));
    assert.equal(isEmailModel('gringo'), true);
    for (const value of ['', 'GRINGO', 'x', null, undefined, 3, {}]) assert.equal(isEmailModel(value), false);
  });
  test('texto do usuário é escapado e não vira HTML', () => {
    const html = renderEmailLayout({ model: 'default', title: '<img src=x onerror=1>', paragraphs: ['<script>alert(1)</script>'] });
    assert.doesNotMatch(html, /<script>|<img src=x/);
    assert.equal(escapeEmailHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
  test('redefinição de senha e confirmação de e-mail têm conteúdo próprio e sem caracteres quebrados', () => {
    const reset = buildPasswordResetEmailHtml('https://x.test/r');
    const confirm = buildMagicLinkEmailHtml('https://x.test/c');
    assert.match(reset, /Redefina sua senha/);
    assert.match(reset, /Redefinir senha/);
    assert.match(confirm, /Confirme seu e-mail/);
    assert.doesNotMatch(reset + confirm, /Ã|Â|�/);
    assert.match(reset, /https:\/\/x\.test\/r/);
  });
  test('o modelo muda o comprovante de teste da liberação, que exige novo teste', () => {
    assert.notEqual(releaseTemplateHash('default'), releaseTemplateHash('gringo'));
    assert.equal(releaseTemplateHash(), releaseTemplateHash('default'));
  });
});

describe('modelo padrão: API e persistência (banco local)', () => {
  before(async () => { await wipeAll(); });
  beforeEach(async () => { await wipeAll(); clearEmailModelCache(); setTestSession(null); });
  after(async () => { await wipeAll(); await prisma.$disconnect(); });

  const loginRoot = async () => {
    const root = await makeUser({ role: 'ADMIN', email: 'raiz@example.com', emailVerified: new Date() });
    setTestSession(root.id);
    return root;
  };

  test('sem registro, vale o padrão; o valor salvo é lido e um valor corrompido volta ao padrão', async () => {
    assert.equal(await getEmailModel(), 'default');
    await prisma.appSetting.create({ data: { key: 'email.model', value: { model: 'invalido' } } });
    clearEmailModelCache();
    assert.equal(await getEmailModel(), 'default');
    const root = await loginRoot();
    await setEmailModel('gringo', root.id);
    clearEmailModelCache();
    assert.equal(await getEmailModel(), 'gringo');
  });
  test('só o Super Administrador lê e altera; anônimo e administrador comum são barrados', async () => {
    assert.ok([401, 403].includes((await modelRoute.GET()).status));
    assert.ok([401, 403].includes((await modelRoute.PUT(req('PUT', { model: 'gringo' }))).status));
    const common = await makeUser({ role: 'ADMIN', email: 'comum@example.com', emailVerified: new Date() });
    setTestSession(common.id);
    assert.equal((await modelRoute.GET()).status, 403);
    assert.equal((await modelRoute.PUT(req('PUT', { model: 'gringo' }))).status, 403);
    assert.equal(await prisma.appSetting.count(), 0);
  });
  test('PUT grava o modelo, registra na auditoria e a prévia de templates passa a usar o novo modelo', async () => {
    const root = await loginRoot();
    const before = await (await modelRoute.GET()).json();
    assert.equal(before.model, 'default');
    assert.equal(before.models.length, EMAIL_MODEL_KEYS.length);
    const response = await modelRoute.PUT(req('PUT', { model: 'gringo' }));
    assert.equal(response.status, 200);
    assert.equal((await prisma.appSetting.findUniqueOrThrow({ where: { key: 'email.model' } })).updatedById, root.id);
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'emails.model_change' } });
    assert.ok(audit);
    const templates = await (await templatesRoute.GET()).json();
    assert.equal(templates.model, 'gringo');
    assert.ok(templates.templates.every((t: { html: string }) => t.html.includes(EMAIL_MODELS.gringo.logo.file)));
  });
  test('modelo desconhecido ou corpo inválido é recusado e nada muda', async () => {
    await loginRoot();
    for (const body of [{ model: 'inexistente' }, { model: 5 }, {}, null]) assert.equal((await modelRoute.PUT(req('PUT', body))).status, 400);
    assert.equal(await prisma.appSetting.count(), 0);
  });
});
