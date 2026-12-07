import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdAccount, makeAdmin, makeBanner, makeBusiness, makePayment, makeUser, prisma, uid, wipeAll } from './support/fixtures.ts';
import { executeBulkDelete, previewBulkDelete } from '@/lib/admin-bulk-delete';

const makeEvent = (createdById: string) =>
  prisma.event.create({ data: { title: `Evento ${uid()}`, slug: `e-${uid()}`, description: 'd', venueName: 'v', startsAt: new Date(), locationLabel: 'x', regionKey: 'miami-fl', createdById } });
const makeNews = () =>
  prisma.newsArticle.create({ data: { title: `Notícia ${uid()}`, category: 'geral', source: 'fonte', externalUrl: 'https://example.com/n', imageUrl: 'https://example.com/n.png' } });
const makeSuggestion = (userId: string) => prisma.suggestion.create({ data: { category: 'IMPROVEMENT', message: `Sugestão ${uid()}`, userId } });

describe('exclusão em lote (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('eventos: apaga os selecionados com avaliações e favoritos; os não selecionados ficam', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const fan = await makeUser();
    const [a, b, keep] = [await makeEvent(owner.id), await makeEvent(owner.id), await makeEvent(owner.id)];
    await prisma.eventFavorite.create({ data: { eventId: a.id, userId: fan.id } });
    await prisma.eventRating.create({ data: { eventId: b.id, userId: fan.id, stars: 4 } });

    const preview = await previewBulkDelete('event', [a.id, b.id]);
    assert.equal(preview.items.length, 2);
    assert.equal(preview.items.find((item) => item.id === a.id)?.totals.eventFavorite, 1);

    const results = await executeBulkDelete({ entity: 'event', ids: [a.id, b.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.ok(results.every((item) => item.ok));
    assert.equal(await prisma.event.count({ where: { id: { in: [a.id, b.id] } } }), 0);
    assert.equal(await prisma.eventFavorite.count(), 0);
    assert.equal(await prisma.eventRating.count(), 0);
    assert.ok(await prisma.event.findUnique({ where: { id: keep.id } }));
    assert.ok(await prisma.user.findUnique({ where: { id: owner.id } }));
  });

  test('um item que falha não desfaz os outros, e o motivo é devolvido', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const real = await makeEvent(owner.id);
    const results = await executeBulkDelete({ entity: 'event', ids: ['clzzzzzzzzzzzzzzzzzzzzzzz', real.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(results[0].ok, false);
    assert.match((results[0] as { error: string }).error, /não encontrado/i);
    assert.equal(results[1].ok, true);
    assert.equal(await prisma.event.findUnique({ where: { id: real.id } }), null);
  });

  test('notícias: leva comentários, denúncias e curtidas; exclusão definitiva é só do admin (moderador é recusado)', async () => {
    const admin = await makeAdmin();
    const moderator = await makeUser({ role: 'MODERATOR' });
    const reader = await makeUser();
    const article = await makeNews();
    const comment = await prisma.newsComment.create({ data: { articleId: article.id, authorId: reader.id, content: 'oi' } });
    await prisma.newsCommentReport.create({ data: { commentId: comment.id, reporterId: admin.id } });
    await prisma.newsArticleLike.create({ data: { articleId: article.id, userId: reader.id } });

    const [refused] = await executeBulkDelete({ entity: 'news', ids: [article.id], actorUserId: moderator.id, confirmTestPayments: false });
    assert.equal(refused.ok, false, 'moderador não exclui notícia de vez');
    assert.equal(await prisma.newsArticle.count(), 1);

    const [done] = await executeBulkDelete({ entity: 'news', ids: [article.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(done.ok, true);
    assert.equal(await prisma.newsArticle.count(), 0);
    assert.equal(await prisma.newsComment.count(), 0);
    assert.equal(await prisma.newsCommentReport.count(), 0);
    assert.equal(await prisma.newsArticleLike.count(), 0);
    assert.ok(await prisma.user.findUnique({ where: { id: reader.id } }));

    // Moderador também não exclui eventos.
    const owner = await makeUser();
    const event = await makeEvent(owner.id);
    const [denied] = await executeBulkDelete({ entity: 'event', ids: [event.id], actorUserId: moderator.id, confirmTestPayments: false });
    assert.equal(denied.ok, false);
    assert.ok(await prisma.event.findUnique({ where: { id: event.id } }));
  });

  test('banners: checkout pendente que o Stripe não reconhece (ou sem Stripe) não impede a exclusão', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const account = await makeAdAccount([user.id]);
    const banner = await makeBanner(account.id, user.id);
    await makePayment(banner.id, { status: 'PENDING', paidAt: null, providerSessionId: `cs_test_${uid()}` });
    const [done] = await executeBulkDelete({ entity: 'banner', ids: [banner.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(done.ok, true);
    assert.equal(await prisma.banner.findUnique({ where: { id: banner.id } }), null);
    assert.equal(await prisma.adPayment.count(), 0);
  });

  test('banners: pagamento exige a confirmação; com ela o pagamento sai e o registro financeiro fica', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const account = await makeAdAccount([user.id]);
    const banner = await makeBanner(account.id, user.id);
    const session = `cs_live_${uid()}`;
    await makePayment(banner.id, { providerSessionId: session });
    await prisma.adImpression.create({ data: { bannerId: banner.id, placement: 'FEED' } });
    await prisma.adCharge.create({ data: { bannerId: banner.id, amountCents: 10, billingMode: 'CPC', sourceType: 'click' } });

    const [refused] = await executeBulkDelete({ entity: 'banner', ids: [banner.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(refused.ok, false);
    assert.ok(await prisma.banner.findUnique({ where: { id: banner.id } }));
    assert.equal(await prisma.paymentRecord.count(), 0);

    const [done] = await executeBulkDelete({ entity: 'banner', ids: [banner.id], actorUserId: admin.id, confirmTestPayments: true });
    assert.equal(done.ok, true);
    assert.equal(await prisma.banner.findUnique({ where: { id: banner.id } }), null);
    assert.equal(await prisma.adPayment.count(), 0);
    assert.equal(await prisma.adImpression.count(), 0);
    assert.equal(await prisma.adCharge.count(), 0);
    // A conta Ads e o usuário continuam; o registro financeiro permanece.
    assert.ok(await prisma.adAccount.findUnique({ where: { id: account.id } }));
    assert.equal((await prisma.paymentRecord.findFirstOrThrow({ where: { providerSessionId: session } })).mode, 'live');
  });

  test('sugestões: apaga só as selecionadas', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const [a, b] = [await makeSuggestion(user.id), await makeSuggestion(user.id)];
    const [done] = await executeBulkDelete({ entity: 'suggestion', ids: [a.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(done.ok, true);
    assert.equal(await prisma.suggestion.findUnique({ where: { id: a.id } }), null);
    assert.ok(await prisma.suggestion.findUnique({ where: { id: b.id } }));
  });

  test('negócios em lote usam a prévia de cada um; sem a prévia (ou com conteúdo novo depois dela) o item é recusado', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const first = await makeBusiness(owner.id);
    const second = await makeBusiness(owner.id);
    const third = await makeBusiness(owner.id);
    const preview = await previewBulkDelete('business', [first.id, second.id, third.id]);
    const expected = Object.fromEntries(preview.items.map((item) => [item.id, item.manifest ?? {}]));
    // Conteúdo novo ligado ao segundo depois da prévia.
    await prisma.event.create({ data: { title: 'novo', slug: `n-${uid()}`, description: 'd', venueName: 'v', startsAt: new Date(), locationLabel: 'x', regionKey: 'miami-fl', createdById: owner.id, businessId: second.id } });

    const results = await executeBulkDelete({ entity: 'business', ids: [first.id, second.id, third.id], actorUserId: admin.id, confirmTestPayments: false, expected });
    assert.deepEqual(results.map((item) => item.ok), [true, false, true]);
    assert.equal(await prisma.business.findUnique({ where: { id: first.id } }), null);
    assert.ok(await prisma.business.findUnique({ where: { id: second.id } }));
    assert.equal(await prisma.business.findUnique({ where: { id: third.id } }), null);

    const [noPreview] = await executeBulkDelete({ entity: 'business', ids: [second.id], actorUserId: admin.id, confirmTestPayments: false });
    assert.equal(noPreview.ok, false);
    assert.ok(await prisma.business.findUnique({ where: { id: second.id } }));
  });
});
