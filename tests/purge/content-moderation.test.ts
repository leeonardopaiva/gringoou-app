import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdmin, makeUser, prisma, wipeAll } from './support/fixtures.ts';
import { SuspensionError, applyContentAction, listContent, suspendUser, unsuspendUser } from '@/lib/content-moderation';

const post = (authorId: string, content: string, extra: Record<string, unknown> = {}) =>
  prisma.communityPost.create({ data: { authorId, content, regionKey: 'test', locationLabel: 'Teste', ...extra } });
const comment = (postId: string, authorId: string, content: string, extra: Record<string, unknown> = {}) =>
  prisma.postComment.create({ data: { postId, authorId, content, ...extra } });

describe('moderação de posts e comentários (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('filtra posts por texto, autor, situação, período e denúncia, com paginação', async () => {
    const ana = await makeUser({ name: 'Ana Souza', username: 'ana' });
    const beto = await makeUser({ name: 'Beto', username: 'beto' });
    const old = await post(ana.id, 'promoção antiga', { createdAt: new Date(Date.now() - 40 * 86_400_000) });
    const reported = await post(beto.id, 'oferta suspeita');
    await post(ana.id, 'bom dia', { status: 'REMOVED' });
    await prisma.postReport.create({ data: { postId: reported.id, authorId: ana.id, reason: 'spam' } });

    assert.equal((await listContent({ kind: 'posts' })).items.length, 3);
    assert.deepEqual((await listContent({ kind: 'posts', q: 'OFERTA' })).items.map((item) => item.id), [reported.id]);
    assert.equal((await listContent({ kind: 'posts', author: 'souza' })).items.length, 2);
    assert.equal((await listContent({ kind: 'posts', authorId: beto.id })).items.length, 1);
    assert.equal((await listContent({ kind: 'posts', status: 'REMOVED' })).items.length, 1);
    assert.equal((await listContent({ kind: 'posts', days: 30 })).items.some((item) => item.id === old.id), false);
    assert.deepEqual((await listContent({ kind: 'posts', reportedOnly: true })).items.map((item) => item.id), [reported.id]);

    for (let index = 0; index < 26; index += 1) await post(beto.id, `lote ${index}`);
    const first = await listContent({ kind: 'posts' });
    assert.equal(first.items.length, 25);
    assert.equal(first.hasMore, true);
    const second = await listContent({ kind: 'posts', cursor: first.items[24].id });
    assert.equal(first.items.length + second.items.length, 29);
    assert.equal(second.hasMore, false);
  });

  test('comentários: filtra por situação e autor; ocultar/restaurar e excluir (com respostas)', async () => {
    const ana = await makeUser({ username: 'ana2' });
    const beto = await makeUser();
    const base = await post(ana.id, 'post base');
    const root = await comment(base.id, beto.id, 'comentário ofensivo');
    await comment(base.id, ana.id, 'resposta', { parentId: root.id });

    assert.equal((await listContent({ kind: 'comments', authorId: beto.id })).items.length, 1);
    assert.deepEqual(await applyContentAction('comments', root.id, 'hide'), { found: true });
    assert.equal((await listContent({ kind: 'comments', status: 'HIDDEN' })).items.length, 1);
    assert.equal((await prisma.postComment.findUniqueOrThrow({ where: { id: root.id } })).isHidden, true);
    await applyContentAction('comments', root.id, 'unhide');
    assert.equal((await listContent({ kind: 'comments', status: 'HIDDEN' })).items.length, 0);

    await applyContentAction('comments', root.id, 'delete');
    assert.equal(await prisma.postComment.count(), 0);
    assert.equal((await applyContentAction('comments', root.id, 'delete')).found, false);
  });

  test('post: apagar é reversível e excluir leva comentários e denúncias junto', async () => {
    const ana = await makeUser();
    const target = await post(ana.id, 'post', { imageUrl: 'https://example.com/foto.png' });
    await comment(target.id, ana.id, 'oi');
    await applyContentAction('posts', target.id, 'remove');
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: target.id } })).status, 'REMOVED');
    await applyContentAction('posts', target.id, 'restore');
    assert.equal((await prisma.communityPost.findUniqueOrThrow({ where: { id: target.id } })).status, 'PUBLISHED');
    assert.equal((await applyContentAction('posts', target.id, 'delete')).found, true);
    assert.equal(await prisma.communityPost.count(), 0);
    assert.equal(await prisma.postComment.count(), 0);
  });

  test('bloquear: marca o usuário, remove sessões e (opcional) esconde posts e comentários; desbloquear reverte', async () => {
    const moderator = await makeUser({ role: 'MODERATOR' });
    const spammer = await makeUser();
    const other = await makeUser();
    const mine = await post(spammer.id, 'spam');
    await post(other.id, 'normal');
    await comment(mine.id, spammer.id, 'spam 2');
    await prisma.session.create({ data: { sessionToken: `t${spammer.id}`, userId: spammer.id, expires: new Date(Date.now() + 86_400_000) } });

    const removed = await suspendUser({ id: moderator.id, role: 'MODERATOR' }, spammer.id, { reason: ' spam ', removeContent: true });
    assert.deepEqual(removed, { posts: 1, comments: 1 });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: spammer.id } });
    assert.ok(row.suspendedAt);
    assert.equal(row.suspendedReason, 'spam');
    assert.equal(row.suspendedById, moderator.id);
    assert.equal(await prisma.session.count({ where: { userId: spammer.id } }), 0);
    assert.equal((await prisma.communityPost.findFirstOrThrow({ where: { authorId: other.id } })).status, 'PUBLISHED');

    await unsuspendUser({ id: moderator.id, role: 'MODERATOR' }, spammer.id);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: spammer.id } })).suspendedAt, null);
  });

  test('bloquear: nunca a si mesmo nem admin; moderador só é bloqueado por admin; sem apagar conteúdo por padrão', async () => {
    const admin = await makeAdmin();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const other = await makeUser({ role: 'MODERATOR' });
    const user = await makeUser();
    await post(user.id, 'fica');

    const code = (promise: Promise<unknown>) => promise.then(() => 'ok', (error) => (error instanceof SuspensionError ? error.code : 'other'));
    assert.equal(await code(suspendUser({ id: admin.id, role: 'ADMIN' }, admin.id, {})), 'SELF');
    assert.equal(await code(suspendUser({ id: moderator.id, role: 'MODERATOR' }, admin.id, {})), 'PROTECTED');
    assert.equal(await code(suspendUser({ id: admin.id, role: 'ADMIN' }, admin.id, {})), 'SELF');
    assert.equal(await code(suspendUser({ id: moderator.id, role: 'MODERATOR' }, other.id, {})), 'PROTECTED');
    assert.equal(await code(suspendUser({ id: admin.id, role: 'ADMIN' }, other.id, {})), 'ok');
    assert.equal(await code(suspendUser({ id: admin.id, role: 'ADMIN' }, 'inexistente', {})), 'NOT_FOUND');
    assert.deepEqual(await suspendUser({ id: moderator.id, role: 'MODERATOR' }, user.id, {}), { posts: 0, comments: 0 });
    assert.equal((await prisma.communityPost.findFirstOrThrow({ where: { authorId: user.id } })).status, 'PUBLISHED');
  });
});
