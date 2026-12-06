import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdAccount, makeAdmin, makeBanner, makeBusiness, makeConversation, makePayment, makeUser, manifestOf, prisma, uid, wipeAll } from './support/fixtures.ts';
import { purgeUser, REMOVED_COUPON_EMAIL, REMOVED_USER_MARK } from '@/lib/user-purge';

const run = async (options: { userId: string; actorUserId: string } & Record<string, unknown>) => {
  const preview = await manifestOf([options.userId], (options.deleteBusinessIds as string[]) ?? [], options.transferToUserId as string | undefined);
  return purgeUser({ expected: preview.manifest, confirmTestPayments: true, ...options });
};

describe('exclusão total de usuário (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('3. conta Ads de um negócio preservado passa para o herdeiro e não é apagada', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const heir = await makeUser();
    const business = await makeBusiness(owner.id);
    await prisma.businessMember.create({ data: { businessId: business.id, userId: heir.id, role: 'OWNER' } });
    const account = await makeAdAccount([owner.id], { businessId: business.id });
    const banner = await makeBanner(account.id, owner.id);
    await makePayment(banner.id);

    const result = await run({ userId: owner.id, actorUserId: admin.id });
    assert.equal(result.preservedBusinesses, 1);
    assert.ok(await prisma.adAccount.findUnique({ where: { id: account.id } }), 'a conta Ads foi apagada');
    assert.ok(await prisma.banner.findUnique({ where: { id: banner.id } }), 'a campanha foi apagada');
    const membership = await prisma.adAccountUser.findFirst({ where: { adAccountId: account.id, userId: heir.id } });
    assert.equal(membership?.role, 'BUSINESS_ADMIN');
    assert.equal((await prisma.business.findUnique({ where: { id: business.id } }))?.createdById, heir.id);
    assert.equal(await prisma.user.findUnique({ where: { id: owner.id } }), null);
  });

  test('3b. sem herdeiro, conta Ads de negócio apagado continua sendo apagada', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const business = await makeBusiness(owner.id);
    const account = await makeAdAccount([owner.id], { businessId: business.id });
    await run({ userId: owner.id, actorUserId: admin.id });
    assert.equal(await prisma.adAccount.findUnique({ where: { id: account.id } }), null);
    assert.equal(await prisma.business.findUnique({ where: { id: business.id } }), null);
  });

  test('4. cobranças e impressões de campanhas que ficam não são apagadas nem mudam o gasto', async () => {
    const admin = await makeAdmin();
    const viewer = await makeUser();
    const advertiser = await makeUser();
    const account = await makeAdAccount([advertiser.id]);
    const banner = await makeBanner(account.id, advertiser.id, { spentCents: 1234 });
    await prisma.adCharge.create({ data: { bannerId: banner.id, userId: viewer.id, amountCents: 34, billingMode: 'CPC', sourceType: 'click' } });
    await prisma.adImpression.create({ data: { bannerId: banner.id, userId: viewer.id, placement: 'FEED' } });

    await run({ userId: viewer.id, actorUserId: admin.id });
    assert.equal(await prisma.adCharge.count({ where: { bannerId: banner.id } }), 1);
    assert.equal(await prisma.adImpression.count({ where: { bannerId: banner.id } }), 1);
    assert.equal((await prisma.adCharge.findFirst({ where: { bannerId: banner.id } }))?.userId, null, 'a ligação com o usuário deveria ser solta');
    assert.equal((await prisma.banner.findUnique({ where: { id: banner.id } }))?.spentCents, 1234);
  });

  test('5. cupom do e-mail fica (sem o e-mail, com os usos) e convites de outras pessoas ficam', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const other = await makeUser();
    const account = await makeAdAccount([other.id]);
    const banner = await makeBanner(account.id, other.id);
    const coupon = await prisma.adCoupon.create({ data: { code: `C${uid()}`, assignedEmail: user.email } });
    const redemption = await prisma.adCouponRedemption.create({ data: { couponId: coupon.id, adAccountId: account.id, bannerId: banner.id, userId: user.id } });
    const invite = await prisma.invite.create({ data: { codeHash: uid(), createdById: other.id, email: user.email, usedCount: 1 } });
    await prisma.inviteUsage.create({ data: { inviteId: invite.id, userId: other.id } });
    const ownInvite = await prisma.invite.create({ data: { codeHash: uid(), createdById: user.id } });

    await run({ userId: user.id, actorUserId: admin.id });
    const keptCoupon = await prisma.adCoupon.findUnique({ where: { id: coupon.id } });
    assert.equal(keptCoupon?.assignedEmail, REMOVED_COUPON_EMAIL);
    const keptRedemption = await prisma.adCouponRedemption.findUnique({ where: { id: redemption.id } });
    assert.equal(keptRedemption?.userId, REMOVED_USER_MARK);
    const keptInvite = await prisma.invite.findUnique({ where: { id: invite.id } });
    assert.ok(keptInvite);
    assert.equal(keptInvite.email, null);
    assert.equal(await prisma.inviteUsage.count({ where: { inviteId: invite.id } }), 1);
    assert.equal(await prisma.invite.findUnique({ where: { id: ownInvite.id } }), null, 'o convite do próprio usuário deveria sair');
  });

  test('2. a execução recusa apagar o que a prévia não listou', async () => {
    const admin = await makeAdmin();
    const owner = await makeUser();
    const co = await makeUser();
    const business = await makeBusiness(owner.id);
    await prisma.businessMember.create({ data: { businessId: business.id, userId: co.id, role: 'OWNER' } });
    const preview = await manifestOf([owner.id]);
    assert.deepEqual(preview.manifest.business, [], 'com um co-dono, o negócio deveria ser preservado na prévia');
    // Depois da prévia, o co-dono sai: o negócio passaria a ser apagado.
    await prisma.businessMember.deleteMany({ where: { businessId: business.id, userId: co.id } });
    await assert.rejects(
      purgeUser({ userId: owner.id, actorUserId: admin.id, expected: preview.manifest, confirmTestPayments: true }),
      (error: Error) => error.message === 'PLAN_CHANGED',
    );
    assert.ok(await prisma.user.findUnique({ where: { id: owner.id } }), 'o usuário foi apagado mesmo assim');
    assert.ok(await prisma.business.findUnique({ where: { id: business.id } }), 'o negócio foi apagado mesmo assim');
  });

  test('2b. conteúdo novo depois da prévia também é recusado; igual à prévia passa', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const other = await makeUser();
    const preview = await manifestOf([user.id]);
    const conversation = await makeConversation(user.id, other.id);
    await assert.rejects(
      purgeUser({ userId: user.id, actorUserId: admin.id, expected: preview.manifest, confirmTestPayments: true }),
      (error: Error) => error.message === 'PLAN_CHANGED',
    );
    const fresh = await manifestOf([user.id]);
    assert.deepEqual(fresh.manifest.marketplaceConversation, [conversation.id]);
    await purgeUser({ userId: user.id, actorUserId: admin.id, expected: fresh.manifest, confirmTestPayments: true });
    assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null);
  });

  test('6. com transferência: tudo passa pela mesma purga; conversas de terceiros aparecem na prévia', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const target = await makeUser();
    const other = await makeUser();
    const business = await makeBusiness(user.id);
    const account = await makeAdAccount([user.id]);
    const event = await prisma.event.create({ data: { title: 'E', slug: `e-${uid()}`, description: 'd', venueName: 'v', startsAt: new Date(), locationLabel: 'x', regionKey: 'miami-fl', createdById: user.id } });
    const conversation = await makeConversation(user.id, other.id);
    await prisma.marketplaceMessage.create({ data: { conversationId: conversation.id, senderId: other.id, content: 'oi' } });

    const preview = await manifestOf([user.id], [], target.id);
    assert.equal(preview.others.marketplaceConversation, 1, 'a conversa com outra pessoa deveria constar como de terceiros');
    assert.equal(preview.others.marketplaceMessage, 1);
    assert.equal(preview.preservedBusinesses.length, 1);
    await purgeUser({ userId: user.id, actorUserId: admin.id, transferToUserId: target.id, expected: preview.manifest, confirmTestPayments: true });
    assert.equal((await prisma.business.findUnique({ where: { id: business.id } }))?.createdById, target.id);
    assert.equal((await prisma.event.findUnique({ where: { id: event.id } }))?.createdById, target.id);
    assert.equal((await prisma.adAccountUser.findFirst({ where: { adAccountId: account.id, userId: target.id } }))?.role, 'BUSINESS_ADMIN');
    assert.equal(await prisma.marketplaceConversation.findUnique({ where: { id: conversation.id } }), null);
  });

  test('6b. transferência: campanha apagada com pagamento de produção mantém o registro financeiro; conta transferida segue inteira', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const target = await makeUser();
    // Campanha sem conta Ads, do próprio usuário: seria apagada mesmo com transferência.
    const loose = await makeBanner(null, user.id);
    await makePayment(loose.id, { providerSessionId: `cs_live_${uid()}` });
    const liveSession = (await prisma.adPayment.findFirstOrThrow({ where: { bannerId: loose.id } })).providerSessionId;
    // Sem a confirmação do admin, nada é apagado.
    await assert.rejects(run({ userId: user.id, actorUserId: admin.id, transferToUserId: target.id, confirmTestPayments: false }), (error: Error) => error.message === 'PAID_PAYMENTS_ACK_REQUIRED');
    assert.ok(await prisma.user.findUnique({ where: { id: user.id } }));
    assert.ok(await prisma.banner.findUnique({ where: { id: loose.id } }));
    // Com a confirmação, o pagamento sai do app mas o registro financeiro permanente fica.
    await run({ userId: user.id, actorUserId: admin.id, transferToUserId: target.id });
    assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null);
    assert.equal(await prisma.adPayment.count({ where: { bannerId: loose.id } }), 0);
    const record = await prisma.paymentRecord.findFirstOrThrow({ where: { providerSessionId: liveSession } });
    assert.equal(record.mode, 'live');
    assert.equal(record.payerEmail, user.email);
    // Já a conta Ads (e a campanha paga em produção) vai inteira para quem recebe, sem apagar o pagamento.
    const second = await makeUser();
    const account = await makeAdAccount([second.id]);
    const kept = await makeBanner(account.id, second.id);
    await makePayment(kept.id, { providerSessionId: `cs_live_${uid()}` });
    await run({ userId: second.id, actorUserId: admin.id, transferToUserId: target.id });
    assert.ok(await prisma.banner.findUnique({ where: { id: kept.id } }));
    assert.equal(await prisma.adPayment.count({ where: { bannerId: kept.id } }), 1);
  });

  test('administrador nunca é excluído e quem não é admin não executa', async () => {
    const admin = await makeAdmin();
    const other = await makeAdmin();
    const user = await makeUser();
    const plain = await makeUser();
    await assert.rejects(purgeUser({ userId: other.id, actorUserId: admin.id, expected: (await manifestOf([user.id])).manifest }), (error: Error) => error.message === 'ADMIN_PROTECTED');
    await assert.rejects(purgeUser({ userId: user.id, actorUserId: plain.id, expected: (await manifestOf([user.id])).manifest }), (error: Error) => error.message === 'ACTOR_NOT_ADMIN');
  });
});
