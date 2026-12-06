import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdAccount, makeBanner, makePayment, makeUser, prisma, uid, wipeAll } from './support/fixtures.ts';
// @ts-expect-error módulo .mjs sem tipos
import { MARKER_TOKEN, ResetBlockedError, createLaunchReset } from '../../scripts/launch-reset-core.mjs';

type Session = { status: string; payment_status: string; livemode: boolean };

/** Stripe de mentira: guarda o que foi expirado e permite simular sessão paga ou falha ao expirar. */
const fakeStripe = (sessions: Record<string, Session>, options: { failExpire?: boolean } = {}) => {
  const expired: string[] = [];
  return {
    expired,
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          if (!sessions[id]) throw new Error('No such checkout.session');
          return sessions[id];
        },
        expire: async (id: string) => {
          if (options.failExpire) throw new Error('não deu para expirar');
          expired.push(id);
          sessions[id] = { ...sessions[id], status: 'expired' };
        },
      },
    },
    paymentIntents: { retrieve: async () => { throw new Error('não usado'); }, cancel: async () => undefined },
  };
};

const open = (livemode = true): Session => ({ status: 'open', payment_status: 'unpaid', livemode });

const setup = (stripe: unknown) => {
  const lines: string[] = [];
  const reset = createLaunchReset({ prisma, stripe, log: (line: string) => lines.push(line) });
  /** Mesma sequência do script: relatório, bloqueios, encerrar no Stripe e só então apagar. */
  const runAll = async () => {
    const { blockers, seen, openPayments } = await reset.report();
    if (blockers.length) throw new ResetBlockedError(`bloqueado: ${blockers.length}`);
    await reset.closeOpenCheckouts(openPayments);
    return reset.wipe(seen, 'Serializable');
  };
  return { reset, lines, runAll };
};

const adBannerWithPayment = async (payment: Record<string, unknown>) => {
  const user = await makeUser();
  const account = await makeAdAccount([user.id]);
  const banner = await makeBanner(account.id, user.id);
  const row = await makePayment(banner.id, payment);
  return { banner, row, account };
};

describe('reset de lançamento (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('1. checkout aberto em produção é expirado no Stripe antes de apagar', async () => {
    const sessionId = `cs_live_${uid()}`;
    const { banner } = await adBannerWithPayment({ status: 'PENDING', providerSessionId: sessionId, paidAt: null });
    const stripe = fakeStripe({ [sessionId]: open() });
    const { runAll } = setup(stripe);
    const result = await runAll();
    assert.deepEqual(stripe.expired, [sessionId]);
    assert.equal(result.Banner, 1);
    assert.equal(await prisma.banner.findUnique({ where: { id: banner.id } }), null);
    assert.ok(await prisma.verificationToken.findUnique({ where: { token: MARKER_TOKEN } }));
  });

  test('1b. sessão que já foi paga bloqueia: nada é expirado nem apagado', async () => {
    const sessionId = `cs_live_${uid()}`;
    const { banner } = await adBannerWithPayment({ status: 'PENDING', providerSessionId: sessionId, paidAt: null });
    const stripe = fakeStripe({ [sessionId]: { status: 'complete', payment_status: 'paid', livemode: true } });
    const { runAll, reset } = setup(stripe);
    await assert.rejects(runAll(), (error: Error) => error instanceof ResetBlockedError);
    // Mesmo se o relatório não pegasse (webhook perdido entre uma consulta e outra), o encerramento também recusa.
    const payments = await prisma.adPayment.findMany({ where: { bannerId: banner.id } });
    await assert.rejects(reset.closeOpenCheckouts(payments), (error: Error) => error instanceof ResetBlockedError && /Já pago/.test(error.message));
    assert.deepEqual(stripe.expired, []);
    assert.ok(await prisma.banner.findUnique({ where: { id: banner.id } }));
    assert.equal(await prisma.verificationToken.findUnique({ where: { token: MARKER_TOKEN } }), null);
  });

  test('1c. se não conseguir expirar, aborta sem apagar nada', async () => {
    const sessionId = `cs_live_${uid()}`;
    const { banner } = await adBannerWithPayment({ status: 'PENDING', providerSessionId: sessionId, paidAt: null });
    const stripe = fakeStripe({ [sessionId]: open() }, { failExpire: true });
    const { runAll } = setup(stripe);
    await assert.rejects(runAll(), (error: Error) => error instanceof ResetBlockedError && /Não foi possível encerrar/.test(error.message));
    assert.ok(await prisma.banner.findUnique({ where: { id: banner.id } }));
    assert.equal(await prisma.verificationToken.findUnique({ where: { token: MARKER_TOKEN } }), null);
  });

  test('1d. checkout em modo teste não é tocado no Stripe', async () => {
    const sessionId = `cs_test_${uid()}`;
    await adBannerWithPayment({ status: 'PENDING', providerSessionId: sessionId, paidAt: null });
    const stripe = fakeStripe({});
    const { runAll } = setup(stripe);
    const result = await runAll();
    assert.deepEqual(stripe.expired, []);
    assert.equal(result.Banner, 1);
  });

  test('1e. a mudança de PENDING para FAILED (webhook de sessão expirada) não derruba a conferência', async () => {
    const sessionId = `cs_live_${uid()}`;
    const { row } = await adBannerWithPayment({ status: 'PENDING', providerSessionId: sessionId, paidAt: null });
    const stripe = fakeStripe({ [sessionId]: open() });
    const { reset } = setup(stripe);
    const { seen, openPayments } = await reset.report();
    await reset.closeOpenCheckouts(openPayments);
    await prisma.adPayment.update({ where: { id: row.id }, data: { status: 'FAILED' } });
    await reset.wipe(seen, 'Serializable');
    assert.equal(await prisma.adPayment.count(), 0);
  });

  test('9. institucional com pagamento: pagamento listado e cobranças, impressões e gasto ficam', async () => {
    const house = await makeBanner(null, null, { spentCents: 900 });
    await makePayment(house.id, { providerSessionId: `cs_test_${uid()}` });
    await prisma.adCharge.create({ data: { bannerId: house.id, amountCents: 10, billingMode: 'CPC', sourceType: 'click' } });
    await prisma.adImpression.create({ data: { bannerId: house.id, placement: 'FEED' } });
    const plainHouse = await makeBanner(null, null, { spentCents: 500 });
    await prisma.adCharge.create({ data: { bannerId: plainHouse.id, amountCents: 5, billingMode: 'CPC', sourceType: 'click' } });

    const { runAll, lines } = setup(fakeStripe({}));
    await runAll();
    const text = lines.join('\n');
    assert.match(text, /Pagamentos de banners institucionais \(1\)/);
    assert.equal(await prisma.adCharge.count({ where: { bannerId: house.id } }), 1);
    assert.equal(await prisma.adImpression.count({ where: { bannerId: house.id } }), 1);
    assert.equal((await prisma.banner.findUnique({ where: { id: house.id } }))?.spentCents, 900);
    assert.equal(await prisma.adPayment.count({ where: { bannerId: house.id } }), 1);
    // O institucional sem pagamento segue a regra antiga: cobranças apagadas e gasto zerado.
    assert.equal(await prisma.adCharge.count({ where: { bannerId: plainHouse.id } }), 0);
    assert.equal((await prisma.banner.findUnique({ where: { id: plainHouse.id } }))?.spentCents, 0);
  });

  test('9b. institucional com pagamento de produção bloqueia o reset', async () => {
    const house = await makeBanner(null, null);
    await makePayment(house.id, { providerSessionId: `cs_live_${uid()}` });
    const { runAll } = setup(fakeStripe({}));
    await assert.rejects(runAll(), (error: Error) => error instanceof ResetBlockedError);
    assert.equal(await prisma.verificationToken.findUnique({ where: { token: MARKER_TOKEN } }), null);
  });

  test('9c. banner PAGO sem AdPayment aparece no relatório; sem cupom bloqueia, com cupom só avisa', async () => {
    const user = await makeUser();
    const account = await makeAdAccount([user.id]);
    const unexplained = await makeBanner(account.id, user.id, { paymentStatus: 'PAID' });
    const { runAll, lines } = setup(fakeStripe({}));
    await assert.rejects(runAll(), (error: Error) => error instanceof ResetBlockedError);
    assert.match(lines.join('\n'), /Banners PAGOS sem nenhum registro de pagamento \(1\)/);
    assert.match(lines.join('\n'), /SEM cupom e SEM pagamento/);
    assert.ok(await prisma.banner.findUnique({ where: { id: unexplained.id } }));

    const coupon = await prisma.adCoupon.create({ data: { code: `C${uid()}` } });
    await prisma.adCouponRedemption.create({ data: { couponId: coupon.id, adAccountId: account.id, bannerId: unexplained.id, userId: user.id } });
    const second = setup(fakeStripe({}));
    const result = await second.runAll();
    assert.match(second.lines.join('\n'), /coberto por cupom/);
    assert.equal(result.Banner, 1);
  });

  test('o reset limpa o registro financeiro de TESTE e nunca o de produção', async () => {
    const { row } = await adBannerWithPayment({ providerSessionId: `cs_test_${uid()}` });
    await prisma.paymentRecord.create({ data: { adPaymentId: row.id, provider: 'STRIPE', mode: 'test', status: 'PAID', amountCents: 5000 } });
    await prisma.paymentRecord.create({ data: { adPaymentId: 'pay-live-kept', provider: 'STRIPE', mode: 'live', status: 'PAID', amountCents: 9900 } });
    const { runAll } = setup(fakeStripe({}));
    const result = await runAll();
    assert.equal(result.PaymentRecord, 1);
    assert.equal(await prisma.paymentRecord.count({ where: { mode: 'test' } }), 0);
    assert.equal(await prisma.paymentRecord.count({ where: { mode: 'live' } }), 1);
  });

  test('o reset só roda uma vez por banco', async () => {
    const { runAll } = setup(fakeStripe({}));
    await runAll();
    const again = setup(fakeStripe({}));
    const { seen } = await again.reset.report();
    await assert.rejects(again.reset.wipe(seen, 'Serializable'), /já foi executado/);
  });
});
