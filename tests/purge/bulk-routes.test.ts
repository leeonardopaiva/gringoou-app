import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
delete process.env.ADMIN_MFA_REQUIRED;

const { makeUser, prisma, wipeAll, manifestOf } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const bulkDelete = await import('@/app/api/admin/bulk-delete/route');
const usersBulk = await import('@/app/api/admin/users/bulk-delete/route');
const contentBulk = await import('@/app/api/admin/content/bulk/route');
const newsBulk = await import('@/app/api/admin/news/bulk/route');
const newsItem = await import('@/app/api/admin/news/[id]/route');
const contentItem = await import('@/app/api/admin/content/[kind]/[id]/route');

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const call = (handler: Handler, method: string, body?: unknown, params: Record<string, string> = {}) =>
  handler(new Request('http://localhost/api/test', {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.8.8.8' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), { params: Promise.resolve(params) });

const NONEXISTENT = 'clzzzzzzzzzzzzzzzzzzzzzzz';
const person = (extra: Record<string, unknown> = {}) => makeUser({ regionKey: 'test', onboardingCompleted: true, ...extra });
const news = () => prisma.newsArticle.create({ data: { title: `N ${Math.random()}`, category: 'geral', source: 'fonte', externalUrl: 'https://example.com/n', imageUrl: 'https://example.com/n.png' } });
const post = (authorId: string, content = 'texto') => prisma.communityPost.create({ data: { authorId, content, regionKey: 'test', locationLabel: 'Teste' } });
const comment = (postId: string, authorId: string, content = 'comentario') => prisma.postComment.create({ data: { postId, authorId, content } });

const captureAudit = async (run: () => Promise<unknown>) => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try { await run(); } finally { console.info = original; }
  return lines.flatMap((line) => { try { const parsed = JSON.parse(line); return parsed?.event === 'admin_audit' ? [parsed] : []; } catch { return []; } });
};

describe('Etapa 2: rotas de exclusão e ação em lote (banco local)', () => {
  beforeEach(async () => { await wipeAll(); setTestSession(null); });
  after(async () => { await wipeAll(); await prisma.$disconnect(); });

  test('exclusão definitiva em lote: visitante 401, usuário comum e moderador 403, nada é apagado', async () => {
    const common = await person();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const article = await news();
    const body = { entity: 'news', ids: [article.id], dryRun: false, confirmation: 'EXCLUIR' };
    for (const [who, expected] of [[null, 401], [common.id, 403], [moderator.id, 403]] as const) {
      setTestSession(who);
      const res = await call(bulkDelete.POST as Handler, 'POST', body);
      assert.equal(res.status, expected, `ator ${who ?? 'visitante'}`);
    }
    assert.equal(await prisma.newsArticle.count(), 1);
  });

  test('admin: itens válidos saem, inexistente falha sem parar os outros, motivo vai para o registro sem dados pessoais', async () => {
    const admin = await makeUser({ role: 'ADMIN', email: 'admin.privado@example.com', name: 'Admin Privado' });
    const [a, b] = [await news(), await news()];
    setTestSession(admin.id);

    const preview = await call(bulkDelete.POST as Handler, 'POST', { entity: 'news', ids: [a.id, b.id], dryRun: true });
    assert.equal(preview.status, 200);
    assert.equal((await preview.json()).items.length, 2);

    const noConfirm = await call(bulkDelete.POST as Handler, 'POST', { entity: 'news', ids: [a.id], dryRun: false, confirmation: 'errado' });
    assert.equal(noConfirm.status, 400);
    assert.equal(await prisma.newsArticle.count(), 2);

    let payload: { results: Array<{ id: string; ok: boolean; error?: string }> } = { results: [] };
    const records = await captureAudit(async () => {
      const res = await call(bulkDelete.POST as Handler, 'POST', { entity: 'news', ids: [a.id, NONEXISTENT, b.id], dryRun: false, confirmation: 'EXCLUIR', reason: 'limpeza de teste' });
      assert.equal(res.status, 200);
      payload = await res.json();
    });
    assert.deepEqual(payload.results.map((item) => item.ok), [true, false, true]);
    assert.match(payload.results[1].error ?? '', /não encontrad/i);
    assert.equal(await prisma.newsArticle.count(), 0);
    assert.equal(records.length, 1);
    assert.equal(records[0].action, 'bulk.delete');
    assert.equal(records[0].reason, 'limpeza de teste');
    assert.deepEqual(records[0].meta, { requested: 3, deleted: 2, failed: 1 });
    const text = JSON.stringify(records[0]);
    assert.ok(!text.includes('admin.privado') && !text.includes('Admin Privado'));
  });

  test('limite por lote: mais de 50 itens é recusado (400) e nada é apagado', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const article = await news();
    setTestSession(admin.id);
    const ids = [article.id, ...Array.from({ length: 50 }, (_, index) => `cl${String(index).padStart(23, '0')}`)];
    const res = await call(bulkDelete.POST as Handler, 'POST', { entity: 'news', ids, dryRun: false, confirmation: 'EXCLUIR' });
    assert.equal(res.status, 400);
    assert.equal(await prisma.newsArticle.count(), 1);
  });

  test('posts e comentários: o admin exclui em lote; comentários saem sem tocar no post', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const writer = await person();
    const p1 = await post(writer.id);
    const p2 = await post(writer.id);
    const c1 = await comment(p2.id, writer.id);
    setTestSession(admin.id);

    const delComments = await call(bulkDelete.POST as Handler, 'POST', { entity: 'comment', ids: [c1.id, NONEXISTENT], dryRun: false, confirmation: 'EXCLUIR', reason: 'spam' });
    const commentResults = (await delComments.json()).results as Array<{ ok: boolean }>;
    assert.deepEqual(commentResults.map((item) => item.ok), [true, false]);
    assert.equal(await prisma.postComment.count(), 0);
    assert.equal(await prisma.communityPost.count(), 2);

    const delPosts = await call(bulkDelete.POST as Handler, 'POST', { entity: 'post', ids: [p1.id, p2.id], dryRun: false, confirmation: 'EXCLUIR' });
    assert.deepEqual(((await delPosts.json()).results as Array<{ ok: boolean }>).map((item) => item.ok), [true, true]);
    assert.equal(await prisma.communityPost.count(), 0);
    assert.ok(await prisma.user.findUnique({ where: { id: writer.id } }), 'o autor permanece');
  });

  test('exclusão definitiva individual de post, comentário e notícia: moderador 403, admin 200', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const admin = await makeUser({ role: 'ADMIN' });
    const writer = await person();
    const p = await post(writer.id);
    const article = await news();
    setTestSession(moderator.id);
    assert.equal((await call(contentItem.DELETE as Handler, 'DELETE', {}, { kind: 'posts', id: p.id })).status, 403);
    assert.equal((await call(newsItem.DELETE as Handler, 'DELETE', undefined, { id: article.id })).status, 403);
    assert.equal(await prisma.communityPost.count(), 1);
    assert.equal(await prisma.newsArticle.count(), 1);
    setTestSession(admin.id);
    assert.equal((await call(contentItem.DELETE as Handler, 'DELETE', {}, { kind: 'posts', id: p.id })).status, 200);
    assert.equal((await call(newsItem.DELETE as Handler, 'DELETE', undefined, { id: article.id })).status, 200);
  });

  test('ações reversíveis em lote: moderador pode; usuário comum 403; inexistente falha sem parar; limite; restaurar não pula revisão', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const common = await person();
    const writer = await person();
    const [p1, p2] = [await post(writer.id), await post(writer.id)];
    const external = await prisma.communityPost.create({ data: { authorId: writer.id, content: 'link', regionKey: 'test', locationLabel: 'Teste', externalUrl: 'https://example.com/x' } });
    const c1 = await comment(p1.id, writer.id);

    setTestSession(common.id);
    assert.equal((await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: [p1.id], action: 'remove' })).status, 403);
    setTestSession(null);
    assert.equal((await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: [p1.id], action: 'remove' })).status, 401);
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: p1.id } })).status, 'PUBLISHED');

    setTestSession(moderator.id);
    const records = await captureAudit(async () => {
      const res = await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: [p1.id, NONEXISTENT, p2.id, external.id], action: 'remove', reason: 'spam em massa' });
      assert.equal(res.status, 200);
      assert.deepEqual(((await res.json()).results as Array<{ ok: boolean }>).map((item) => item.ok), [true, false, true, true]);
    });
    assert.equal(await prisma.communityPost.count({ where: { status: 'REMOVED' } }), 3);
    assert.equal(records[0].action, 'content.bulk_remove');
    assert.equal(records[0].actorRole, 'MODERATOR');
    assert.equal(records[0].reason, 'spam em massa');
    assert.ok(!JSON.stringify(records[0]).includes('texto'));

    const restore = await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: [p1.id, external.id], action: 'restore' });
    const restored = (await restore.json()).results as Array<{ id: string; status?: string }>;
    assert.equal(restored.find((item) => item.id === p1.id)?.status, 'PUBLISHED');
    assert.equal(restored.find((item) => item.id === external.id)?.status, 'PENDING_REVIEW', 'post com link volta para a revisão');

    const hide = await call(contentBulk.POST as Handler, 'POST', { kind: 'comments', ids: [c1.id], action: 'hide' });
    assert.equal(hide.status, 200);
    assert.equal((await prisma.postComment.findUniqueOrThrow({ where: { id: c1.id } })).isHidden, true);

    assert.equal((await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: [p1.id], action: 'hide' })).status, 400, 'ação de outro tipo');
    const tooMany = Array.from({ length: 51 }, (_, index) => `id-${index}`);
    assert.equal((await call(contentBulk.POST as Handler, 'POST', { kind: 'posts', ids: tooMany, action: 'remove' })).status, 400, 'limite');
  });

  test('usuários em lote: visitante 401, moderador e comum 403; admin protegido, si mesmo e inexistente; excluído sai e o log não leva dados pessoais', async () => {
    const admin = await makeUser({ role: 'ADMIN', email: 'quem.exclui@example.com' });
    const otherAdmin = await makeUser({ role: 'ADMIN' });
    const moderator = await makeUser({ role: 'MODERATOR' });
    const common = await person();
    const victim = await person({ email: 'vitima.privada@example.com', name: 'Vítima Privada' });
    const base = { userIds: [victim.id], deleteOwnedContent: true, confirmation: 'EXCLUIR 1', dryRun: false };

    for (const [who, expected] of [[null, 401], [common.id, 403], [moderator.id, 403]] as const) {
      setTestSession(who);
      assert.equal((await call(usersBulk.POST as Handler, 'POST', base)).status, expected);
    }
    assert.ok(await prisma.user.findUnique({ where: { id: victim.id } }));

    setTestSession(admin.id);
    assert.equal((await call(usersBulk.POST as Handler, 'POST', { ...base, userIds: [admin.id] })).status, 400, 'a si mesmo');
    assert.equal((await call(usersBulk.POST as Handler, 'POST', { ...base, userIds: [otherAdmin.id], confirmation: 'EXCLUIR 1' })).status, 409, 'admin protegido');
    assert.ok(await prisma.user.findUnique({ where: { id: otherAdmin.id } }));
    assert.equal((await call(usersBulk.POST as Handler, 'POST', { ...base, userIds: [NONEXISTENT] })).status, 404, 'inexistente');
    assert.equal((await call(usersBulk.POST as Handler, 'POST', { ...base, userIds: Array.from({ length: 26 }, (_, index) => `cl${String(index).padStart(23, '0')}`) })).status, 400, 'limite');

    // Admin no meio do lote fica de fora; o restante é excluído.
    const expected = (await manifestOf([victim.id])).manifest;
    const records = await captureAudit(async () => {
      const res = await call(usersBulk.POST as Handler, 'POST', { ...base, userIds: [victim.id, otherAdmin.id], confirmation: 'EXCLUIR 1', expected, reason: 'conta de spam' });
      assert.equal(res.status, 200);
      const payload = await res.json();
      assert.equal(payload.deleted, 1);
      assert.equal(payload.failed, 0);
    });
    assert.equal(await prisma.user.findUnique({ where: { id: victim.id } }), null);
    assert.ok(await prisma.user.findUnique({ where: { id: otherAdmin.id } }), 'admin não é excluído');
    assert.equal(await prisma.user.count({ where: { role: 'ADMIN' } }), 2, 'sempre sobra administrador');
    const record = records.find((item) => item.action === 'user.bulk_purge');
    assert.ok(record);
    assert.equal(record.reason, 'conta de spam');
    const text = JSON.stringify(record);
    assert.ok(!text.includes('vitima.privada') && !text.includes('Vítima Privada') && !text.includes('quem.exclui'));
  });

  test('despublicar notícias em lote: moderador consegue (reversível, motivo no log); visitante 401, comum 403; inexistente falha sem parar; limite', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const common = await person();
    const published = await Promise.all([1, 2].map(() => prisma.newsArticle.create({ data: { title: 'N', category: 'geral', source: 'f', externalUrl: 'https://example.com/n', status: 'PUBLISHED', publishedAt: new Date('2026-01-01T00:00:00Z') } })));
    const ids = published.map((item) => item.id);

    setTestSession(null);
    assert.equal((await call(newsBulk.POST as Handler, 'POST', { action: 'unpublish', ids })).status, 401);
    setTestSession(common.id);
    assert.equal((await call(newsBulk.POST as Handler, 'POST', { action: 'unpublish', ids })).status, 403);
    assert.equal(await prisma.newsArticle.count({ where: { status: 'PUBLISHED' } }), 2);

    setTestSession(moderator.id);
    const records = await captureAudit(async () => {
      const res = await call(newsBulk.POST as Handler, 'POST', { action: 'unpublish', ids: [ids[0], NONEXISTENT, ids[1]], reason: 'fonte duvidosa' });
      assert.equal(res.status, 200);
      assert.deepEqual(((await res.json()).results as Array<{ ok: boolean }>).map((item) => item.ok), [true, false, true]);
    });
    const after = await prisma.newsArticle.findMany({ where: { id: { in: ids } } });
    assert.ok(after.every((item) => item.status === 'DRAFT'));
    assert.ok(after.every((item) => item.publishedAt?.toISOString() === '2026-01-01T00:00:00.000Z'), 'a data de publicação original é mantida');
    assert.equal(records[0].action, 'news.bulk_unpublish');
    assert.equal(records[0].actorRole, 'MODERATOR');
    assert.equal(records[0].reason, 'fonte duvidosa');

    assert.equal((await call(newsBulk.POST as Handler, 'POST', { action: 'unpublish', ids: Array.from({ length: 51 }, (_, index) => `id-${index}`) })).status, 400, 'limite');
    assert.equal((await call(newsBulk.POST as Handler, 'POST', { action: 'delete', ids })).status, 400, 'só despublicar');
  });

});
