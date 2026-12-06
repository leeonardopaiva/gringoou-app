/**
 * Conferência do registro financeiro (PaymentRecord) contra os pagamentos do app e contra o Stripe.
 * Sem `apply`, só relata. Com `apply`, corrige apenas o que é seguro e óbvio:
 *   - cria o registro que faltar para um pagamento confirmado;
 *   - alinha o status do registro com o do pagamento (ex.: reembolsado);
 *   - resolve o modo "unknown" (teste ou produção) perguntando ao Stripe;
 *   - marca como reembolsado o que o Stripe já informa como reembolsado.
 * Diferença de VALOR nunca é corrigida sozinha: só é listada para você decidir.
 */

const CONCURRENCY = 5;

async function inBatches(items, run) {
  const results = [];
  for (let start = 0; start < items.length; start += CONCURRENCY) {
    results.push(...await Promise.all(items.slice(start, start + CONCURRENCY).map(run)));
  }
  return results;
}

const modeFromId = (...ids) => {
  const list = ids.filter(Boolean);
  if (list.some((id) => id.startsWith('cs_live_'))) return 'live';
  if (list.some((id) => id.startsWith('cs_test_'))) return 'test';
  return 'unknown';
};

export function createLedgerReconcile({ prisma, stripe = null, log = console.log }) {
  async function inspectStripe(row) {
    try {
      if (row.providerSessionId?.startsWith('cs_')) {
        const session = await stripe.checkout.sessions.retrieve(row.providerSessionId, { expand: ['payment_intent.latest_charge'] });
        const charge = session.payment_intent && typeof session.payment_intent === 'object' ? session.payment_intent.latest_charge : null;
        return { livemode: session.livemode, paid: session.payment_status === 'paid', amount: session.amount_total, refunded: Boolean(charge && typeof charge === 'object' && charge.refunded) };
      }
      if (row.providerPaymentId?.startsWith('pi_')) {
        const intent = await stripe.paymentIntents.retrieve(row.providerPaymentId, { expand: ['latest_charge'] });
        const charge = intent.latest_charge && typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
        return { livemode: intent.livemode, paid: intent.status === 'succeeded', amount: intent.amount_received, refunded: Boolean(charge?.refunded) };
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'erro' };
    }
    return { error: 'sem identificador do Stripe' };
  }

  async function run({ apply = false } = {}) {
    const summary = { missing: 0, statusDrift: 0, modeResolved: 0, stripeRefunded: 0, amountMismatch: [], stripeUnpaid: [], stripeErrors: [], fixed: 0, checked: 0 };

    // 1) Pagamento confirmado sem registro.
    const payments = await prisma.adPayment.findMany({
      where: { status: { in: ['PAID', 'REFUNDED'] }, provider: { not: 'COURTESY' } },
      select: {
        id: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true, status: true, paidAt: true, createdAt: true, updatedAt: true,
        banner: { select: { name: true, headline: true, adAccount: { select: { id: true, name: true } }, createdBy: { select: { name: true, email: true } } } },
      },
    });
    const records = await prisma.paymentRecord.findMany();
    const byPayment = new Map(records.map((record) => [record.adPaymentId, record]));
    for (const payment of payments) {
      const record = byPayment.get(payment.id);
      if (!record) {
        summary.missing += 1;
        log(`  [sem registro] pagamento ${payment.id} (${payment.status}, ${(payment.amountCents / 100).toFixed(2)} ${payment.currency})`);
        if (apply) {
          const created = await prisma.paymentRecord.create({
            data: {
              adPaymentId: payment.id, provider: payment.provider, providerSessionId: payment.providerSessionId, providerPaymentId: payment.providerPaymentId,
              mode: modeFromId(payment.providerSessionId, payment.providerPaymentId), status: payment.status, amountCents: payment.amountCents, currency: payment.currency,
              paidAt: payment.paidAt ?? payment.createdAt, refundedAt: payment.status === 'REFUNDED' ? payment.updatedAt : null,
              campaignName: payment.banner.headline || payment.banner.name, adAccountId: payment.banner.adAccount?.id ?? null, adAccountName: payment.banner.adAccount?.name ?? null,
              payerName: payment.banner.createdBy?.name ?? null, payerEmail: payment.banner.createdBy?.email ?? null,
            },
          });
          byPayment.set(payment.id, created);
          summary.fixed += 1;
        }
      } else if (record.status !== payment.status) {
        summary.statusDrift += 1;
        log(`  [status diferente] pagamento ${payment.id}: app=${payment.status}, registro=${record.status}`);
        if (apply) {
          await prisma.paymentRecord.update({ where: { id: record.id }, data: { status: payment.status, refundedAt: payment.status === 'REFUNDED' ? record.refundedAt ?? payment.updatedAt : null } });
          summary.fixed += 1;
        }
      }
    }

    // 2) Conferência com o Stripe (precisa da chave): modo, valor, pago e reembolsado.
    if (stripe) {
      const targets = (await prisma.paymentRecord.findMany({ where: { mode: { in: ['live', 'unknown'] } } }));
      await inBatches(targets, async (row) => {
        summary.checked += 1;
        const info = await inspectStripe(row);
        if (info.error) { summary.stripeErrors.push(`${row.adPaymentId}: ${info.error}`); return; }
        if (row.mode === 'unknown') {
          summary.modeResolved += 1;
          log(`  [modo] pagamento ${row.adPaymentId}: ${info.livemode ? 'produção' : 'teste'}`);
          if (apply) { await prisma.paymentRecord.update({ where: { id: row.id }, data: { mode: info.livemode ? 'live' : 'test' } }); summary.fixed += 1; }
        }
        if (!info.paid) summary.stripeUnpaid.push(row.adPaymentId);
        if (info.amount !== null && info.amount !== undefined && info.amount !== row.amountCents) summary.amountMismatch.push(`${row.adPaymentId}: banco=${row.amountCents}, Stripe=${info.amount}`);
        if (info.refunded && row.status !== 'REFUNDED') {
          summary.stripeRefunded += 1;
          log(`  [reembolsado no Stripe] pagamento ${row.adPaymentId}`);
          if (apply) { await prisma.paymentRecord.update({ where: { id: row.id }, data: { status: 'REFUNDED', refundedAt: new Date() } }); summary.fixed += 1; }
        }
      });
    }
    return summary;
  }

  return { run };
}
