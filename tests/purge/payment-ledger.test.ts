import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { makeAdAccount, makeBanner, makePayment, makeUser, prisma, uid, wipeAll } from './support/fixtures.ts';
import { recordPayment } from '@/lib/payment-ledger';
// @ts-expect-error módulo .mjs sem tipos
import { createLedgerReconcile } from '../../scripts/payment-ledger-core.mjs';

const setup = async (payment: Record<string, unknown> = {}) => {
  const user = await makeUser();
  const account = await makeAdAccount([user.id]);
  const banner = await makeBanner(account.id, user.id);
  const row = await makePayment(banner.id, payment);
  return { user, account, banner, row };
};

const stripeFake = (objects: Record<string, Record<string, unknown>>) => ({
  checkout: { sessions: { retrieve: async (id: string) => { if (!objects[id]) throw new Error('No such session'); return objects[id]; } } },
  paymentIntents: { retrieve: async (id: string) => { if (!objects[id]) throw new Error('No such intent'); return objects[id]; } },
});

describe('registro financeiro permanente (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('grava uma vez (idempotente), com campanha, conta e quem pagou; reembolso só atualiza o status', async () => {
    const { user, account, row } = await setup({ providerSessionId: `cs_live_${uid()}` });
    await recordPayment(prisma, row.id);
    await recordPayment(prisma, row.id);
    const record = await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: row.id } });
    assert.equal(await prisma.paymentRecord.count(), 1);
    assert.equal(record.mode, 'live');
    assert.equal(record.status, 'PAID');
    assert.equal(record.amountCents, 5000);
    assert.equal(record.adAccountName, account.name);
    assert.equal(record.payerEmail, user.email);

    await prisma.adPayment.update({ where: { id: row.id }, data: { status: 'REFUNDED' } });
    await recordPayment(prisma, row.id);
    const refunded = await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: row.id } });
    assert.equal(refunded.status, 'REFUNDED');
    assert.ok(refunded.refundedAt);
    assert.equal(refunded.campaignName, record.campaignName);
    assert.equal(await prisma.paymentRecord.count(), 1);
  });

  test('pagamento pendente, falho e cortesia não entram; modo conhecido não volta a "unknown"', async () => {
    const pending = await setup({ status: 'PENDING', paidAt: null });
    const courtesy = await setup({ provider: 'COURTESY', providerSessionId: null, providerPaymentId: `courtesy_${uid()}`, amountCents: 0 });
    assert.equal(await recordPayment(prisma, pending.row.id), null);
    assert.equal(await recordPayment(prisma, courtesy.row.id), null);
    assert.equal(await prisma.paymentRecord.count(), 0);

    const intent = await setup({ providerSessionId: null, providerPaymentId: `pi_${uid()}` });
    await recordPayment(prisma, intent.row.id, { livemode: true });
    await recordPayment(prisma, intent.row.id);
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: intent.row.id } })).mode, 'live');
  });

  test('o registro continua quando campanha, conta e usuário são apagados (sem chave estrangeira)', async () => {
    const { user, banner, row } = await setup({ providerSessionId: `cs_live_${uid()}` });
    await recordPayment(prisma, row.id);
    await prisma.user.delete({ where: { id: user.id } });
    assert.equal(await prisma.banner.findUnique({ where: { id: banner.id } }) ? 1 : 0, 1);
    await prisma.banner.deleteMany({});
    assert.equal(await prisma.adPayment.count(), 0);
    assert.equal(await prisma.paymentRecord.count(), 1);
  });

  test('a carga inicial da migration cria o que faltava, sem duplicar, e ignora cortesia e pagamentos não confirmados', async () => {
    const paid = await setup({ providerSessionId: `cs_test_${uid()}` });
    const refunded = await setup({ status: 'REFUNDED', providerSessionId: null, providerPaymentId: `pi_${uid()}` });
    await setup({ status: 'PENDING', paidAt: null });
    await setup({ provider: 'COURTESY', providerSessionId: null, providerPaymentId: `courtesy_${uid()}`, amountCents: 0 });

    const sql = fs.readFileSync(path.resolve(import.meta.dirname, '../../prisma/migrations/20261206120000_payment_ledger/migration.sql'), 'utf8');
    const backfill = sql.slice(sql.indexOf('INSERT INTO'));
    await prisma.$executeRawUnsafe(backfill);
    await prisma.$executeRawUnsafe(backfill);
    assert.equal(await prisma.paymentRecord.count(), 2);
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: paid.row.id } })).mode, 'test');
    const old = await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: refunded.row.id } });
    assert.equal(old.mode, 'unknown');
    assert.equal(old.status, 'REFUNDED');
    assert.ok(old.refundedAt);
  });

  test('conferência: relata sem gravar; com --apply cria o que faltava e alinha o status', async () => {
    const missing = await setup({ providerSessionId: `cs_live_${uid()}` });
    const drift = await setup({ providerSessionId: `cs_live_${uid()}` });
    await recordPayment(prisma, drift.row.id);
    await prisma.adPayment.update({ where: { id: drift.row.id }, data: { status: 'REFUNDED' } });
    const lines: string[] = [];
    const reconcile = createLedgerReconcile({ prisma, log: (line: string) => lines.push(line) });

    const dry = await reconcile.run({ apply: false });
    assert.equal(dry.missing, 1);
    assert.equal(dry.statusDrift, 1);
    assert.equal(await prisma.paymentRecord.count({ where: { adPaymentId: missing.row.id } }), 0);

    await reconcile.run({ apply: true });
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: missing.row.id } })).mode, 'live');
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: drift.row.id } })).status, 'REFUNDED');
    const again = await reconcile.run({ apply: false });
    assert.equal(again.missing + again.statusDrift, 0);
  });

  test('conferência com o Stripe: resolve o modo, acusa reembolso e mostra valor diferente sem corrigir', async () => {
    const intentId = `pi_${uid()}`;
    const refundedId = `pi_${uid()}`;
    const mismatchId = `pi_${uid()}`;
    const a = await setup({ providerSessionId: null, providerPaymentId: intentId });
    const b = await setup({ providerSessionId: null, providerPaymentId: refundedId });
    const c = await setup({ providerSessionId: null, providerPaymentId: mismatchId });
    for (const item of [a, b, c]) await recordPayment(prisma, item.row.id);
    // a e b são "unknown" (pi_ sem como saber); c também. O Stripe diz o que são.
    const stripe = stripeFake({
      [intentId]: { livemode: true, status: 'succeeded', amount_received: 5000, latest_charge: { refunded: false } },
      [refundedId]: { livemode: true, status: 'succeeded', amount_received: 5000, latest_charge: { refunded: true } },
      [mismatchId]: { livemode: false, status: 'succeeded', amount_received: 4900, latest_charge: { refunded: false } },
    });
    const reconcile = createLedgerReconcile({ prisma, stripe, log: () => undefined });

    const summary = await reconcile.run({ apply: true });
    assert.equal(summary.modeResolved, 3);
    assert.equal(summary.stripeRefunded, 1);
    assert.equal(summary.amountMismatch.length, 1);
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: a.row.id } })).mode, 'live');
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: b.row.id } })).status, 'REFUNDED');
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: c.row.id } })).mode, 'test');
    // O valor diferente não é corrigido sozinho.
    assert.equal((await prisma.paymentRecord.findUniqueOrThrow({ where: { adPaymentId: c.row.id } })).amountCents, 5000);
  });
});
