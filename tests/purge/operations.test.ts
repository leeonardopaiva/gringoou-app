import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.ROOT_ADMIN_EMAILS = 'raiz@example.com';
process.env.ADMIN_EMAILS = 'raiz@example.com,protegido@example.com';
process.env.PRIVATE_BETA_ENABLED = 'false';
process.env.INTEGRATIONS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64');
for (const name of ['VERCEL_ENV', 'ADMIN_MFA_REQUIRED', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'SENTRY_READ_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT', 'SENTRY_API_HOST', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'API_KEY']) delete process.env[name];

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const permissionsRoute = await import('@/app/api/admin/permissions/route');
const auditRoute = await import('@/app/api/admin/audit/route');
const vaultRoute = await import('@/app/api/admin/integrations/vault/route');
const monitoringRoute = await import('@/app/api/admin/monitoring/route');
const incidentRoute = await import('@/app/api/admin/monitoring/[issueId]/route');
const feedbackRoute = await import('@/app/api/admin/feedback/route');
const feedbackItemRoute = await import('@/app/api/admin/feedback/[feedbackId]/route');
const operationsRoute = await import('@/app/api/admin/operations/route');
const capabilitiesRoute = await import('@/app/api/me/capabilities/route');
const userRoute = await import('@/app/api/admin/users/[userId]/route');
const suggestionsRoute = await import('@/app/api/suggestions/route');
const postsRoute = await import('@/app/api/community/posts/route');
const { PERMISSIONS, ROLE_KEYS, roleAllows } = await import('@/lib/authz/catalog');
const { effectivePermissions, permissionBlock } = await import('@/lib/authz/guard');
const { setBreakerState } = await import('@/lib/breakers');
const { clearIntegrationCache, getIntegrationSecret, resolveIntegration } = await import('@/lib/integrations-vault/store');
const { resetSentryStateForTests } = await import('@/lib/sentry-api');

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
let ip = 0;
const request = (url: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.40.0.${++ip % 250}`, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

type Person = { id: string; email: string | null; role: string };
let root: Person;
let admin: Person;
let moderator: Person;
let member: Person;
const as = (person: Person | null) => setTestSession(person?.id ?? null);

const publish = async (denials: Record<string, string[]>, expectedVersion: number) => {
  as(root);
  return permissionsRoute.POST(request('/api/admin/permissions', 'POST', { denials, expectedVersion }));
};
const vault = async (action: string, expectedVersion: number, fields?: Record<string, string>, provider = 'gemini') => {
  as(root);
  const response = await vaultRoute.POST(request('/api/admin/integrations/vault', 'POST', { provider, action, expectedVersion, fields }));
  return { status: response.status, body: await response.json() };
};

const realFetch = globalThis.fetch;

describe('Central de Operações (banco local, serviços externos simulados)', () => {
  before(async () => {
    await wipeAll();
    const profile = { onboardingCompleted: true, regionKey: 'miami-fl', locationLabel: 'Miami, FL' };
    root = await makeUser({ ...profile, role: 'ADMIN', email: 'raiz@example.com', emailVerified: new Date() });
    admin = await makeUser({ ...profile, role: 'ADMIN' });
    moderator = await makeUser({ ...profile, role: 'MODERATOR' });
    member = await makeUser(profile);
  });
  beforeEach(() => { as(null); });
  after(async () => {
    globalThis.fetch = realFetch;
    await prisma.$disconnect();
  });

  test('APIs da Central: anônimo recebe 401; admin comum, moderador e usuário recebem 403', async () => {
    const reads: Array<() => Promise<Response>> = [
      () => permissionsRoute.GET(),
      () => auditRoute.GET(request('/api/admin/audit')),
      () => vaultRoute.GET(),
      () => monitoringRoute.GET(request('/api/admin/monitoring')),
      () => incidentRoute.GET(request('/api/admin/monitoring/1'), params({ issueId: '1' })),
      () => feedbackRoute.GET(request('/api/admin/feedback')),
      () => operationsRoute.GET(),
    ];
    const writes: Array<() => Promise<Response>> = [
      () => permissionsRoute.POST(request('/api/admin/permissions', 'POST', { denials: {}, expectedVersion: 0 })),
      () => vaultRoute.POST(request('/api/admin/integrations/vault', 'POST', { provider: 'gemini', action: 'disable', expectedVersion: 0 })),
      () => feedbackItemRoute.PATCH(request('/api/admin/feedback/x', 'PATCH', { status: 'RESOLVED' }), params({ feedbackId: 'x' })),
    ];
    for (const [person, expected] of [[null, 401], [admin, 403], [moderator, 403], [member, 403]] as const) {
      as(person);
      for (const call of [...reads, ...writes]) assert.equal((await call()).status, expected);
    }
    as(root);
    assert.equal((await permissionsRoute.GET()).status, 200);
  });

  test('sem ROOT_ADMIN_EMAILS ninguém entra (falha fechada)', async () => {
    const saved = process.env.ROOT_ADMIN_EMAILS;
    try {
      process.env.ROOT_ADMIN_EMAILS = '';
      as(root);
      assert.equal((await permissionsRoute.GET()).status, 403);
    } finally {
      process.env.ROOT_ADMIN_EMAILS = saved;
    }
  });

  test('paridade: sem nenhuma versão publicada vale exatamente o padrão do código', async () => {
    assert.equal(await prisma.accessPolicyRevision.count(), 0);
    for (const role of ROLE_KEYS) {
      const effective = await effectivePermissions({ role, email: 'qualquer@example.com' });
      const expected = PERMISSIONS.filter((item) => !item.protected && item.roles.includes(role)).map((item) => item.key);
      assert.deepEqual([...effective].sort(), expected.sort(), role);
    }
  });

  test('permissão desconhecida é negada e protegida só vale para o Super Administrador', async () => {
    assert.equal((await permissionBlock({ role: 'ADMIN', email: root.email }, 'inventada'))?.status, 403);
    assert.equal((await permissionBlock({ role: 'ADMIN', email: admin.email }, 'integrations.manage'))?.status, 403);
    assert.equal(await permissionBlock({ role: 'ADMIN', email: root.email }, 'integrations.manage'), null);
  });

  test('a matriz recusa permissão protegida, desconhecida, perfil inexistente e concessão fora do perfil', async () => {
    for (const denials of [{ ADMIN: ['integrations.manage'] }, { ADMIN: ['inventada'] }, { DEUS: ['news.manage'] }, { USER: ['users.manage'] }]) {
      assert.equal((await publish(denials as Record<string, string[]>, 0)).status, 400);
    }
    assert.equal(await prisma.accessPolicyRevision.count(), 0);
  });

  test('bloquear vale na requisição seguinte, com conflito de versão, auditoria e restauração', async () => {
    assert.equal((await publish({ MODERATOR: ['news.manage'], USER: ['posts.create'] }, 0)).status, 200);
    assert.equal((await publish({}, 0)).status, 409);

    assert.equal((await permissionBlock({ role: 'MODERATOR', email: moderator.email }, 'news.manage'))?.status, 403);
    assert.equal(await permissionBlock({ role: 'ADMIN', email: admin.email }, 'news.manage'), null);
    assert.equal(roleAllows('USER', 'posts.create', { USER: ['posts.create'] }), false);

    as(member);
    const blocked = await postsRoute.POST(request('/api/community/posts', 'POST', { content: 'texto' }));
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'PERMISSION_DENIED');
    const mine = await (await capabilitiesRoute.GET()).json();
    assert.ok(!mine.permissions.includes('posts.create'));
    assert.ok(!mine.permissions.includes('integrations.manage'));

    assert.equal((await publish({}, 1)).status, 200);
    assert.equal(await permissionBlock({ role: 'MODERATOR', email: moderator.email }, 'news.manage'), null);
    assert.equal(await prisma.accessPolicyRevision.count(), 2, 'restaurar é publicar de novo; nada é apagado');
    assert.ok(await prisma.adminAuditLog.count({ where: { action: 'permissions.update' } }) >= 2);
  });

  test('excluir usuários depende de editar usuários', async () => {
    assert.equal((await publish({ ADMIN: ['users.manage'] }, 2)).status, 200);
    assert.equal((await permissionBlock({ role: 'ADMIN', email: admin.email }, 'users.delete'))?.status, 403);
    assert.equal((await publish({}, 3)).status, 200);
  });

  test('escrita vinda de outra origem é recusada', async () => {
    as(root);
    const response = await permissionsRoute.POST(request('/api/admin/permissions', 'POST', { denials: { USER: ['posts.react'] }, expectedVersion: 4 }, { origin: 'https://malicioso.example' }));
    assert.equal(response.status, 403);
  });

  test('admin comum não consegue virar Super Administrador trocando e-mails', async () => {
    const update = (target: Person, data: Record<string, unknown>) => userRoute.PUT(
      request(`/api/admin/users/${target.id}`, 'PUT', { name: 'Pessoa Teste', username: `nome${target.id.slice(-6)}`, email: target.email, phone: '', role: target.role, regionKey: 'miami-fl', onboardingCompleted: true, ...data }),
      params({ userId: target.id }),
    );
    as(admin);
    for (const [target, data] of [[root, { email: 'outro@example.com' }], [root, { role: 'USER' }], [admin, { email: 'raiz@example.com' }], [member, { email: 'protegido@example.com' }]] as const) {
      const response = await update(target, data);
      assert.equal(response.status, 403, JSON.stringify(data));
      assert.equal((await response.json()).code, 'PROTECTED_ACCOUNT');
    }
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: root.id } })).email, 'raiz@example.com');
  });

  test('pausar uma função bloqueia a API, preserva os dados e não é contornável pelo perfil', async () => {
    const before = await prisma.communityPost.count();
    await setBreakerState({ key: 'module.posts', paused: true, reason: 'teste', actorId: root.id });
    try {
      as(member);
      const response = await postsRoute.POST(request('/api/community/posts', 'POST', { content: 'texto' }));
      assert.equal(response.status, 503);
      assert.equal(await prisma.communityPost.count(), before);
    } finally {
      await setBreakerState({ key: 'module.posts', paused: false, reason: 'fim', actorId: root.id });
    }
  });

  test('cofre: cifrado, mascarado, só ativa depois de testar, reverte e desativa sem cair no ambiente', async () => {
    const first = 'AIzaPrimeiraChaveDeTeste0001';
    const second = 'AIzaSegundaChaveDeTeste00002';
    process.env.GEMINI_API_KEY = 'AIzaChaveDoAmbienteDeTeste003';
    clearIntegrationCache();
    globalThis.fetch = async () => new Response('{}', { status: 200 });
    try {
      assert.equal(await getIntegrationSecret('gemini'), process.env.GEMINI_API_KEY);

      assert.equal((await vault('save', 0, { apiKey: first })).status, 200);
      const row = await prisma.integrationConfig.findUniqueOrThrow({ where: { provider: 'gemini' } });
      assert.ok(!JSON.stringify(row).includes(first), 'nunca em texto puro no banco');
      assert.equal(await getIntegrationSecret('gemini'), process.env.GEMINI_API_KEY, 'candidata não entra em uso');
      assert.equal((await vault('activate', 1)).status, 409, 'sem teste não ativa');
      assert.equal((await vault('save', 1, { apiKey: '••••0001' })).status, 400, 'valor mascarado é recusado');

      assert.equal((await vault('test', 1)).body.ok, true);
      assert.equal((await vault('activate', 1)).status, 200);
      assert.equal(await getIntegrationSecret('gemini'), first);

      as(root);
      const listed = await (await vaultRoute.GET()).text();
      assert.ok(!listed.includes(first) && !listed.includes(process.env.GEMINI_API_KEY!));
      assert.ok(listed.includes('••••0001'));

      assert.equal((await vault('save', 2, { apiKey: second })).status, 200);
      assert.equal((await vault('test', 3)).body.ok, true);
      assert.equal((await vault('activate', 3)).status, 200);
      assert.equal(await getIntegrationSecret('gemini'), second);
      assert.equal((await vault('rollback', 4)).status, 200);
      assert.equal(await getIntegrationSecret('gemini'), first);
      assert.equal((await vault('disable', 4)).status, 409, 'versão antiga');
      assert.equal((await vault('disable', 5)).status, 200);
      assert.equal(await getIntegrationSecret('gemini'), null);
      assert.equal((await resolveIntegration('gemini')).source, 'disabled');

      const history = await prisma.adminAuditLog.findMany({ where: { targetType: 'integration' } });
      assert.ok(history.length >= 6);
      assert.ok(!JSON.stringify(history).includes(first) && !JSON.stringify(history).includes(second));
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.GEMINI_API_KEY;
      clearIntegrationCache();
    }
  });

  test('Sentry: sem configuração a tela informa, sem erro', async () => {
    as(root);
    const body = await (await monitoringRoute.GET(request('/api/admin/monitoring'))).json();
    assert.deepEqual([body.available, body.code], [false, 'not_configured']);
  });

  test('Sentry: só projetos autorizados, token no cabeçalho, cache, dados limpos e 429', async () => {
    process.env.SENTRY_READ_TOKEN = 'sntrys_token_de_teste_123456';
    process.env.SENTRY_ORG = 'org-teste';
    process.env.SENTRY_PROJECT = 'web';
    clearIntegrationCache();
    resetSentryStateForTests();
    const calls: Array<{ url: string; auth: string | null }> = [];
    const issue = { id: '10', shortId: 'WEB-1', title: 'Erro de fulano@example.com', culprit: 'GET /api/marketplace', project: { slug: 'web' }, level: 'error', status: 'unresolved', count: '7', userCount: 0, metadata: { value: 'Bearer abcdefghijklmnop' }, permalink: 'https://org-teste.sentry.io/issues/10/' };
    globalThis.fetch = async (input: any, init?: any) => {
      calls.push({ url: String(input), auth: new Headers(init?.headers).get('authorization') });
      return new Response(JSON.stringify([issue, { ...issue, id: '11', project: { slug: 'alheio' } }]), { status: 200 });
    };
    try {
      as(root);
      const text = await (await monitoringRoute.GET(request('/api/admin/monitoring?project=alheio'))).text();
      const body = JSON.parse(text);
      assert.equal(body.available, true);
      assert.deepEqual(body.incidents.map((item: any) => item.id), ['10']);
      assert.ok(!text.includes('sntrys_') && !text.includes('fulano@example.com') && !text.includes('abcdefghijklmnop'));
      assert.equal(body.incidents[0].usersAffected, null);
      assert.ok(calls[0].url.startsWith('https://sentry.io/api/0/organizations/org-teste/issues/?'));
      assert.ok(calls[0].url.includes('project=web') && !calls[0].url.includes('alheio') && calls[0].url.includes('environment=production'));
      assert.equal(calls[0].auth, 'Bearer sntrys_token_de_teste_123456');

      await monitoringRoute.GET(request('/api/admin/monitoring?project=alheio'));
      assert.equal(calls.length, 1, 'resposta em cache');

      resetSentryStateForTests();
      globalThis.fetch = async () => new Response('', { status: 429, headers: { 'retry-after': '30' } });
      const limited = await (await monitoringRoute.GET(request('/api/admin/monitoring'))).json();
      assert.deepEqual([limited.available, limited.code], [false, 'rate_limited']);
    } finally {
      globalThis.fetch = realFetch;
      for (const name of ['SENTRY_READ_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT']) delete process.env[name];
      clearIntegrationCache();
      resetSentryStateForTests();
    }
  });

  test('feedback: contexto só quando enviado, triagem pelo Super Administrador e histórico', async () => {
    as(member);
    const sent = await suggestionsRoute.POST(request('/api/suggestions', 'POST', { category: 'BUG', message: 'O botão não responde', module: 'marketplace' }));
    assert.equal(sent.status, 200);
    const { suggestion } = await sent.json();
    assert.equal((await suggestionsRoute.POST(request('/api/suggestions', 'POST', { category: 'BUG', message: 'Outro relato aqui', context: { path: '/x?token=1' } }))).status, 400);
    const stored = await prisma.suggestion.findUniqueOrThrow({ where: { id: suggestion.id } });
    assert.deepEqual([stored.context, stored.sentryEventId, stored.priority], [null, null, 'NORMAL']);

    as(root);
    const patch = (body: unknown) => feedbackItemRoute.PATCH(request(`/api/admin/feedback/${suggestion.id}`, 'PATCH', body), params({ feedbackId: suggestion.id }));
    assert.equal((await patch({ assigneeId: member.id })).status, 400);
    assert.equal((await patch({ message: 'reescrito' })).status, 400, 'o texto da pessoa não é editável');
    assert.equal((await patch({ status: 'IN_PROGRESS', priority: 'HIGH', assigneeId: admin.id, internalNotes: 'nota interna sigilosa' })).status, 200);
    const log = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'feedback.update' } });
    assert.ok(!JSON.stringify(log).includes('sigilosa'));
    const page = await (await feedbackRoute.GET(request('/api/admin/feedback?status=IN_PROGRESS'))).json();
    assert.equal(page.total, 1);
  });

  test('telas: redirecionamento no servidor, rota antiga preservada e menu só do Super Administrador', () => {
    const page = read('app/[...slug]/page.tsx');
    const sections = read('lib/admin-sections.ts');
    for (const section of ['operations', 'features', 'permissions', 'monitoring', 'feedback', 'audit', 'integrations', 'emails']) {
      assert.ok(sections.includes(`'${section}'`), section);
      assert.match(read('components/admin/AdminShell.tsx'), new RegExp(`/admin/${section}'[^}]*rootOnly: true`), section);
    }
    assert.match(page, /ROOT_ADMIN_SECTIONS/);
    assert.match(read('next.config.ts'), /\/admin\/breakers[\s\S]*\/admin\/features/);
  });
});
