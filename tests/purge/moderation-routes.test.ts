import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
process.env.STRIPE_SECRET_KEY = 'sk_test_apenas_para_teste_local';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_apenas_para_teste_local';

const { makeUser, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const { setTestCookies } = await import('./support/next-headers-stub.mjs');
const { ADMIN_MFA_COOKIE, createAdminMfaToken } = await import('@/lib/admin-mfa');
const contentList = await import('@/app/api/admin/content/route');
const contentItem = await import('@/app/api/admin/content/[kind]/[id]/route');
const suspension = await import('@/app/api/admin/users/[userId]/suspension/route');
const commentRoute = await import('@/app/api/community/posts/[postId]/comments/[commentId]/route');
const searchRoute = await import('@/app/api/search/route');
const publicProfile = await import('@/app/api/users/[username]/public/route');
const mentionsRoute = await import('@/app/api/mentions/route');
const webhook = await import('@/app/api/webhooks/stripe/route');
const resetRequest = await import('@/app/api/auth/password-reset/request/route');
const resetConfirm = await import('@/app/api/auth/password-reset/confirm/route');
const { getCommunityPostsPage } = await import('@/lib/server/community-posts');

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const call = (handler: Handler, method: string, path: string, body?: unknown, params: Record<string, string> = {}) =>
  handler(new Request(`http://localhost${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.9.9' },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), { params: Promise.resolve(params) });

const post = (authorId: string, content: string, extra: Record<string, unknown> = {}) =>
  prisma.communityPost.create({ data: { authorId, content, regionKey: 'test', locationLabel: 'Teste', ...extra } });
const comment = (postId: string, authorId: string, content: string, extra: Record<string, unknown> = {}) =>
  prisma.postComment.create({ data: { postId, authorId, content, ...extra } });
const person = (extra: Record<string, unknown> = {}) => makeUser({ regionKey: 'test', onboardingCompleted: true, ...extra });

/** Captura as linhas de log de auditoria geradas durante `run`. */
const captureAudit = async (run: () => Promise<unknown>) => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { await run(); } finally { console.info = original; }
  return lines.flatMap((line) => { try { const parsed = JSON.parse(line); return parsed?.event === 'admin_audit' ? [parsed] : []; } catch { return []; } });
};

describe('rotas de moderação: quem pode o quê (banco local)', () => {
  beforeEach(async () => {
    await wipeAll();
    setTestSession(null);
    setTestCookies({});
    delete process.env.ADMIN_MFA_REQUIRED;
  });
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('visitante 401, usuário comum e dono do conteúdo 403, moderador e admin 200, em TODAS as rotas de moderação', async () => {
    const owner = await person();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const admin = await makeUser({ role: 'ADMIN' });
    const target = await person();
    const p = await post(owner.id, 'post do dono');
    const c = await comment(p.id, owner.id, 'comentário do dono');

    const attempts: Array<[string, () => Promise<Response>]> = [
      ['GET content', () => call(contentList.GET as Handler, 'GET', '/api/admin/content')],
      ['PATCH post', () => call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/posts/${p.id}`, { action: 'remove' }, { kind: 'posts', id: p.id })],
      ['PATCH comment', () => call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/comments/${c.id}`, { action: 'hide' }, { kind: 'comments', id: c.id })],
      ['POST suspension', () => call(suspension.POST as Handler, 'POST', `/api/admin/users/${target.id}/suspension`, {}, { userId: target.id })],
      ['DELETE suspension', () => call(suspension.DELETE as Handler, 'DELETE', `/api/admin/users/${target.id}/suspension`, undefined, { userId: target.id })],
    ];

    setTestSession(null);
    for (const [name, run] of attempts) assert.equal((await run()).status, 401, `visitante em ${name}`);

    // O dono do conteúdo é só um usuário comum para as rotas de moderação.
    setTestSession(owner.id);
    for (const [name, run] of attempts) assert.equal((await run()).status, 403, `dono em ${name}`);

    const stranger = await person();
    setTestSession(stranger.id);
    for (const [name, run] of attempts) assert.equal((await run()).status, 403, `usuário comum em ${name}`);
    // Nada mudou no banco com as tentativas negadas.
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: p.id } })).status, 'PUBLISHED');
    assert.equal((await prisma.postComment.findUniqueOrThrow({ where: { id: c.id } })).isHidden, false);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).suspendedAt, null);

    for (const actor of [moderator, admin]) {
      setTestSession(actor.id);
      for (const [name, run] of attempts) assert.equal((await run()).status, 200, `${actor.role} em ${name}`);
    }
  });

  test('usuário comum nunca age sobre o conteúdo de outro pelas rotas do próprio dono (IDOR)', async () => {
    const owner = await person();
    const other = await person();
    const p = await post(owner.id, 'post do dono');
    const c = await comment(p.id, owner.id, 'comentário do dono');
    setTestSession(other.id);
    const edit = await call(commentRoute.PUT as Handler, 'PUT', `/api/community/posts/${p.id}/comments/${c.id}`, { content: 'sequestrado' }, { postId: p.id, commentId: c.id });
    assert.equal(edit.status, 403);
    const remove = await call(commentRoute.DELETE as Handler, 'DELETE', `/api/community/posts/${p.id}/comments/${c.id}`, undefined, { postId: p.id, commentId: c.id });
    assert.equal(remove.status, 403);
    assert.equal((await prisma.postComment.findUniqueOrThrow({ where: { id: c.id } })).content, 'comentário do dono');
  });

  test('papel removido perde o acesso na hora', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    setTestSession(moderator.id);
    assert.equal((await call(contentList.GET as Handler, 'GET', '/api/admin/content')).status, 200);
    await prisma.user.update({ where: { id: moderator.id }, data: { role: 'USER' } });
    assert.equal((await call(contentList.GET as Handler, 'GET', '/api/admin/content')).status, 403);
  });

  test('R-05: com a segunda etapa ligada, moderador e admin sem confirmação recebem 403; com o cookie, 200', async () => {
    process.env.ADMIN_MFA_REQUIRED = 'true';
    const moderator = await makeUser({ role: 'MODERATOR' });
    const admin = await makeUser({ role: 'ADMIN' });
    for (const actor of [moderator, admin]) {
      setTestSession(actor.id);
      setTestCookies({});
      const blocked = await call(contentList.GET as Handler, 'GET', '/api/admin/content');
      assert.equal(blocked.status, 403, `${actor.role} sem MFA`);
      assert.equal((await blocked.json()).code, 'ADMIN_MFA_REQUIRED');
      // Token de outra pessoa não vale.
      setTestCookies({ [ADMIN_MFA_COOKIE]: createAdminMfaToken('outra-pessoa') });
      assert.equal((await call(contentList.GET as Handler, 'GET', '/api/admin/content')).status, 403, `${actor.role} com token alheio`);
      setTestCookies({ [ADMIN_MFA_COOKIE]: createAdminMfaToken(actor.id) });
      assert.equal((await call(contentList.GET as Handler, 'GET', '/api/admin/content')).status, 200, `${actor.role} com MFA`);
    }
  });

  test('R-05: a busca de autor não encontra por trecho do e-mail', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const writer = await person({ name: 'Zeca Teste', username: 'zeca', email: 'segredo.unico@example.com' });
    await post(writer.id, 'texto qualquer do zeca');
    setTestSession(admin.id);
    const byEmail = await (await call(contentList.GET as Handler, 'GET', '/api/admin/content?kind=posts&author=segredo.unico')).json();
    assert.equal(byEmail.items.length, 0, 'e-mail não pode servir de filtro');
    const byName = await (await call(contentList.GET as Handler, 'GET', '/api/admin/content?kind=posts&author=zeca')).json();
    assert.equal(byName.items.length, 1);
    assert.equal(JSON.stringify(byName).includes('segredo.unico'), false, 'e-mail nunca volta na resposta');
  });

  test('R-04: restaurar não pula a revisão de post com link externo', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const writer = await person();
    const withLink = await post(writer.id, 'post com link', { externalUrl: 'https://example.com/a', status: 'REMOVED' });
    const plain = await post(writer.id, 'post sem link', { status: 'REMOVED' });
    setTestSession(admin.id);
    const first = await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/posts/${withLink.id}`, { action: 'restore' }, { kind: 'posts', id: withLink.id });
    assert.equal(first.status, 200);
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: withLink.id } })).status, 'PENDING_REVIEW');
    await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/posts/${plain.id}`, { action: 'restore' }, { kind: 'posts', id: plain.id });
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: plain.id } })).status, 'PUBLISHED');
  });

  test('R-01: comentário oculto some da leitura pública e dos contadores (e volta ao reexibir)', async () => {
    const writer = await person();
    const reader = await person();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const p = await post(writer.id, 'post com comentários');
    const visible = await comment(p.id, writer.id, 'comentário visível');
    const offensive = await comment(p.id, writer.id, 'comentário ofensivo');
    const reply = await comment(p.id, writer.id, 'resposta ofensiva', { parentId: visible.id });
    await comment(p.id, writer.id, 'resposta boa', { parentId: visible.id });

    const read = async () => {
      const page = await getCommunityPostsPage({ session: { user: { id: reader.id, role: 'USER', regionKey: 'test' } } as never, regionKey: 'test', limit: 5, offset: 0 });
      return page.posts.find((item) => item.id === p.id)!;
    };
    let current = await read();
    assert.equal(current.commentCount, 4);

    setTestSession(moderator.id);
    for (const target of [offensive, reply]) {
      const result = await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/comments/${target.id}`, { action: 'hide' }, { kind: 'comments', id: target.id });
      assert.equal(result.status, 200);
    }
    current = await read();
    const text = JSON.stringify(current.comments);
    assert.equal(text.includes('comentário ofensivo'), false, 'comentário oculto não pode vir na leitura pública');
    assert.equal(text.includes('resposta ofensiva'), false, 'resposta oculta também não');
    assert.equal(text.includes('comentário visível'), true);
    assert.equal(text.includes('resposta boa'), true);
    assert.equal(current.commentCount, 2, 'o contador só conta os visíveis');

    await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/comments/${offensive.id}`, { action: 'unhide' }, { kind: 'comments', id: offensive.id });
    assert.equal(JSON.stringify((await read()).comments).includes('comentário ofensivo'), true);
  });

  test('R-06: usuário suspenso some da busca, das menções e do perfil público; outras coisas dele não são alteradas', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const viewer = await person();
    const target = await person({ name: 'Fulano Buscavel', username: 'fulanobuscavel' });
    const business = await prisma.business.create({ data: { name: 'Negócio do fulano', slug: 'neg-fulano', category: 'food', address: 'Rua 1', locationLabel: 'Miami', regionKey: 'test', createdById: target.id } });

    setTestSession(viewer.id);
    const search = async () => JSON.stringify(await (await call(searchRoute.GET as Handler, 'GET', '/api/search?q=Buscavel&category=people')).json());
    const mentions = async () => JSON.stringify(await (await call(mentionsRoute.GET as Handler, 'GET', '/api/mentions?q=fulano')).json());
    const profile = () => call(publicProfile.GET as Handler, 'GET', '/api/users/fulanobuscavel/public', undefined, { username: 'fulanobuscavel' });
    assert.ok((await search()).includes('fulanobuscavel'), 'antes da suspensão aparece na busca');
    assert.ok((await mentions()).includes('fulanobuscavel'), 'antes da suspensão aparece nas menções');
    assert.equal((await profile()).status, 200);

    setTestSession(moderator.id);
    assert.equal((await call(suspension.POST as Handler, 'POST', `/api/admin/users/${target.id}/suspension`, { reason: 'teste' }, { userId: target.id })).status, 200);

    setTestSession(viewer.id);
    assert.equal((await search()).includes('fulanobuscavel'), false, 'busca');
    assert.equal((await mentions()).includes('fulanobuscavel'), false, 'menções');
    assert.equal((await profile()).status, 404, 'perfil público');
    // Não ampliou além do combinado: o negócio dele continua como estava.
    assert.equal((await prisma.business.findUniqueOrThrow({ where: { id: business.id } })).status, business.status);
  });

  test('proteções: ninguém suspende a si mesmo nem admin; moderador só é suspenso por admin', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const otherAdmin = await makeUser({ role: 'ADMIN' });
    const moderator = await makeUser({ role: 'MODERATOR' });
    const otherModerator = await makeUser({ role: 'MODERATOR' });
    const suspend = (id: string) => call(suspension.POST as Handler, 'POST', `/api/admin/users/${id}/suspension`, {}, { userId: id });

    setTestSession(moderator.id);
    assert.equal((await suspend(moderator.id)).status, 400, 'a si mesmo');
    assert.equal((await suspend(admin.id)).status, 403, 'admin protegido');
    assert.equal((await suspend(otherModerator.id)).status, 403, 'moderador por moderador');
    setTestSession(admin.id);
    assert.equal((await suspend(admin.id)).status, 400);
    assert.equal((await suspend(otherAdmin.id)).status, 403);
    assert.equal((await suspend(otherModerator.id)).status, 200, 'admin suspende moderador');
    assert.equal((await suspend('id-que-nao-existe')).status, 404);
  });

  test('R-02: cada ação gera um registro estruturado, com quem, ação, alvo e motivo, e sem conteúdo nem dados pessoais', async () => {
    const admin = await makeUser({ role: 'ADMIN', email: 'admin.secreto@example.com', name: 'Admin Secreto' });
    const writer = await person({ name: 'Autora Privada', email: 'autora.privada@example.com' });
    const p = await post(writer.id, 'TEXTO SENSÍVEL DO POST');
    const c = await comment(p.id, writer.id, 'TEXTO SENSÍVEL DO COMENTÁRIO');
    setTestSession(admin.id);

    const records = await captureAudit(async () => {
      await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/posts/${p.id}`, { action: 'remove', reason: 'spam' }, { kind: 'posts', id: p.id });
      await call(contentItem.PATCH as Handler, 'PATCH', `/api/admin/content/comments/${c.id}`, { action: 'hide' }, { kind: 'comments', id: c.id });
      await call(suspension.POST as Handler, 'POST', `/api/admin/users/${writer.id}/suspension`, { reason: 'assédio', removeContent: true }, { userId: writer.id });
      await call(suspension.DELETE as Handler, 'DELETE', `/api/admin/users/${writer.id}/suspension`, undefined, { userId: writer.id });
      await call(contentItem.DELETE as Handler, 'DELETE', `/api/admin/content/posts/${p.id}`, { reason: 'fim' }, { kind: 'posts', id: p.id });
    });
    assert.deepEqual(records.map((item) => item.action), ['content.remove', 'content.hide', 'user.suspend', 'user.unsuspend', 'content.delete']);
    for (const record of records) {
      assert.equal(record.actorId, admin.id);
      assert.equal(record.actorRole, 'ADMIN');
      assert.ok(!Number.isNaN(Date.parse(record.at)));
      assert.ok(record.targetType && record.targetIds.length === 1);
    }
    assert.equal(records[0].reason, 'spam');
    assert.equal(records[2].reason, 'assédio');
    const everything = JSON.stringify(records);
    for (const secret of ['TEXTO SENSÍVEL', 'Autora Privada', 'autora.privada', 'admin.secreto', 'Admin Secreto']) {
      assert.equal(everything.includes(secret), false, `o log não pode conter "${secret}"`);
    }
    // Tentativa negada não gera registro de sucesso.
    setTestSession(writer.id);
    const denied = await captureAudit(async () => { await call(contentList.GET as Handler, 'GET', '/api/admin/content'); });
    assert.equal(denied.length, 0);
  });

  test('R-07/R-08: corpo e filtros inválidos voltam 400 (nunca 500)', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const target = await person();
    setTestSession(admin.id);
    const badBody = await call(suspension.POST as Handler, 'POST', `/api/admin/users/${target.id}/suspension`, { reason: 123 }, { userId: target.id });
    assert.equal(badBody.status, 400);
    const tooLong = await call(suspension.POST as Handler, 'POST', `/api/admin/users/${target.id}/suspension`, { reason: 'x'.repeat(400) }, { userId: target.id });
    assert.equal(tooLong.status, 400);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).suspendedAt, null);
    for (const query of ['days=abc', 'days=-5', 'kind=zzz', 'status=QUALQUER', `q=${'a'.repeat(200)}`, `authorId=${'b'.repeat(80)}`]) {
      assert.equal((await call(contentList.GET as Handler, 'GET', `/api/admin/content?${query}`)).status, 400, query);
    }
    const brokenPatch = await call(contentItem.PATCH as Handler, 'PATCH', '/api/admin/content/posts/x', '{quebrado', { kind: 'posts', id: 'x' });
    assert.equal(brokenPatch.status, 400);
    const wrongKindAction = await call(contentItem.PATCH as Handler, 'PATCH', '/api/admin/content/comments/x', { action: 'remove' }, { kind: 'comments', id: 'x' });
    assert.equal(wrongKindAction.status, 400);
  });

  test('F-08: recuperação de senha com JSON quebrado ou senha enorme volta 400', async () => {
    const broken = (handler: Handler, path: string) => handler(new Request(`http://localhost${path}`, { method: 'POST', headers: { 'x-forwarded-for': '10.8.8.8' }, body: '{quebrado' }), { params: Promise.resolve({}) });
    assert.equal((await broken(resetRequest.POST as Handler, '/api/auth/password-reset/request')).status, 400);
    assert.equal((await broken(resetConfirm.POST as Handler, '/api/auth/password-reset/confirm')).status, 400);
    const huge = await call(resetConfirm.POST as Handler, 'POST', '/api/auth/password-reset/confirm', { token: 'a'.repeat(64), password: `Aa1!${'x'.repeat(300)}` });
    assert.equal(huge.status, 400);
  });

  test('F-14: webhook com assinatura inválida devolve mensagem fixa (sem detalhe da biblioteca)', async () => {
    const response = await webhook.POST(new Request('http://localhost/api/webhooks/stripe', {
      method: 'POST',
      headers: { 'stripe-signature': 't=1,v1=assinatura-falsa', 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'evt_falso', type: 'payment_intent.succeeded' }),
    }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Assinatura Stripe inválida.' });
  });
});
