import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdAccount, makeAdmin, makeBanner, makeBusiness, makePayment, makeUser, prisma, uid, wipeAll } from './support/fixtures.ts';
import { previewBusinessPurge, purgeBusiness } from '@/lib/business-purge';
import { PurgeBlockedError } from '@/lib/ads/checkout-closing';

const makeEvent = (createdById: string, businessId: string | null) =>
  prisma.event.create({ data: { title: 'E', slug: `e-${uid()}`, description: 'd', venueName: 'v', startsAt: new Date(), locationLabel: 'x', regionKey: 'miami-fl', createdById, businessId } });
const makeJob = (createdById: string, businessId: string | null) =>
  prisma.job.create({ data: { title: 'J', company: 'C', description: 'd', employmentType: 'full', locationLabel: 'x', createdById, businessId } });
const makePost = (authorId: string, businessAuthorId: string | null) =>
  prisma.communityPost.create({ data: { content: 'p', authorId, businessAuthorId, regionKey: 'miami-fl', locationLabel: 'x' } });

const run = async (businessId: string, actorUserId: string, extra: Record<string, unknown> = {}) => {
  const preview = (await previewBusinessPurge(businessId))!;
  return purgeBusiness({ businessId, actorUserId, expected: preview.manifest, ...extra });
};

describe('exclusão de um negócio, sem excluir o usuário (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('apaga o negócio e tudo o que é dele; o usuário e o conteúdo de outros negócios ficam', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const fan = await makeUser();
    const business = await makeBusiness(owner.id, { imageUrl: 'https://example.com/b.png' });
    const other = await makeBusiness(owner.id);
    await prisma.businessFavorite.create({ data: { businessId: business.id, userId: fan.id } });
    await prisma.businessRating.create({ data: { businessId: business.id, userId: fan.id, stars: 5 } });
    await prisma.businessSlugRedirect.create({ data: { businessId: business.id, slug: `antigo-${uid()}` } });
    const event = await makeEvent(owner.id, business.id);
    await prisma.eventFavorite.create({ data: { eventId: event.id, userId: fan.id } });
    const job = await makeJob(owner.id, business.id);
    const post = await makePost(owner.id, business.id);
    const conversation = await prisma.marketplaceConversation.create({ data: { buyerId: fan.id, sellerId: owner.id, businessId: business.id } });
    await prisma.marketplaceMessage.create({ data: { conversationId: conversation.id, senderId: fan.id, content: 'oi' } });
    const account = await makeAdAccount([owner.id], { businessId: business.id });
    const banner = await makeBanner(account.id, owner.id);
    await makePayment(banner.id, { providerSessionId: `cs_test_${uid()}` });
    // Conteúdo de OUTRO negócio do mesmo usuário e conteúdo solto não podem ser tocados.
    const keepEvent = await makeEvent(owner.id, other.id);
    const looseEvent = await makeEvent(owner.id, null);
    const loosePost = await makePost(owner.id, null);

    const result = await run(business.id, admin.id, { confirmTestPayments: true });

    assert.equal(result.totals.business, 1);
    for (const gone of [
      await prisma.business.findUnique({ where: { id: business.id } }),
      await prisma.event.findUnique({ where: { id: event.id } }),
      await prisma.job.findUnique({ where: { id: job.id } }),
      await prisma.communityPost.findUnique({ where: { id: post.id } }),
      await prisma.marketplaceConversation.findUnique({ where: { id: conversation.id } }),
      await prisma.adAccount.findUnique({ where: { id: account.id } }),
      await prisma.banner.findUnique({ where: { id: banner.id } }),
    ]) assert.equal(gone, null);
    assert.equal(await prisma.marketplaceMessage.count({ where: { conversationId: conversation.id } }), 0);
    assert.equal(await prisma.adPayment.count({ where: { bannerId: banner.id } }), 0);
    assert.equal(await prisma.eventFavorite.count({ where: { eventId: event.id } }), 0);
    assert.equal(await prisma.businessFavorite.count({ where: { businessId: business.id } }), 0);
    assert.equal(await prisma.businessRating.count({ where: { businessId: business.id } }), 0);
    assert.equal(await prisma.businessSlugRedirect.count({ where: { businessId: business.id } }), 0);
    // O usuário e o que não é deste negócio continuam.
    assert.ok(await prisma.user.findUnique({ where: { id: owner.id } }));
    assert.ok(await prisma.user.findUnique({ where: { id: fan.id } }));
    assert.ok(await prisma.business.findUnique({ where: { id: other.id } }));
    assert.ok(await prisma.event.findUnique({ where: { id: keepEvent.id } }));
    assert.ok(await prisma.event.findUnique({ where: { id: looseEvent.id } }));
    assert.ok(await prisma.communityPost.findUnique({ where: { id: loosePost.id } }));
    assert.deepEqual(result.images.leftover, []);
  });

  test('pagamento exige a confirmação do admin; com ela o pagamento sai do app e o registro financeiro permanece', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const business = await makeBusiness(owner.id);
    const account = await makeAdAccount([owner.id], { businessId: business.id });
    const banner = await makeBanner(account.id, owner.id);
    const session = `cs_live_${uid()}`;
    await makePayment(banner.id, { providerSessionId: session });

    await assert.rejects(run(business.id, admin.id), /PAID_PAYMENTS_ACK_REQUIRED/);
    assert.ok(await prisma.adAccount.findUnique({ where: { id: account.id } }));
    assert.equal(await prisma.paymentRecord.count(), 0);

    await run(business.id, admin.id, { confirmTestPayments: true });
    assert.equal(await prisma.business.findUnique({ where: { id: business.id } }), null);
    assert.equal(await prisma.adPayment.count({ where: { bannerId: banner.id } }), 0);
    const record = await prisma.paymentRecord.findFirstOrThrow({ where: { providerSessionId: session } });
    assert.equal(record.mode, 'live');
    assert.equal(record.amountCents, 5000);
    assert.equal(record.adAccountName, account.name);
    assert.equal(record.payerEmail, owner.email);
  });

  test('o endereço do negócio apagado pode ser usado de novo', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const business = await makeBusiness(owner.id);
    await run(business.id, admin.id);
    const again = await makeBusiness(owner.id, { slug: business.slug });
    assert.equal(again.slug, business.slug);
  });

  test('recusa se algo novo ficou ligado ao negócio depois da prévia', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const business = await makeBusiness(owner.id);
    const preview = (await previewBusinessPurge(business.id))!;
    const late = await makeEvent(owner.id, business.id);
    await assert.rejects(
      purgeBusiness({ businessId: business.id, actorUserId: admin.id, expected: preview.manifest }),
      (error: Error) => error instanceof PurgeBlockedError && error.message === 'PLAN_CHANGED',
    );
    assert.ok(await prisma.business.findUnique({ where: { id: business.id } }));
    assert.ok(await prisma.event.findUnique({ where: { id: late.id } }));
  });

  test('quem não é admin não executa; negócio inexistente dá erro claro', async () => {
    const owner = await makeUser();
    const business = await makeBusiness(owner.id);
    const preview = (await previewBusinessPurge(business.id))!;
    await assert.rejects(purgeBusiness({ businessId: business.id, actorUserId: owner.id, expected: preview.manifest }), /ACTOR_NOT_ADMIN/);
    assert.ok(await prisma.business.findUnique({ where: { id: business.id } }));
    const admin = await makeAdmin();
    await assert.rejects(purgeBusiness({ businessId: 'clzzzzzzzzzzzzzzzzzzzzzzz', actorUserId: admin.id, expected: preview.manifest }), /BUSINESS_NOT_FOUND/);
    assert.equal(await previewBusinessPurge('clzzzzzzzzzzzzzzzzzzzzzzz'), null);
  });
});
