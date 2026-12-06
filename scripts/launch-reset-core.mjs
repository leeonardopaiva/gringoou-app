/**
 * Regras do reset de lançamento (scripts/reset-launch-data.mjs). Ficam aqui, sem efeito ao importar, para
 * poderem ser testadas em banco local (tests/purge/launch-reset.test.ts).
 *
 * Recebe o cliente do Prisma e o do Stripe (ou null) já prontos: usa só a credencial que o script pediu.
 */

export const CONFIRM_PHRASE = 'ZERAR DADOS DE TESTE';
/** Marcador de execução: um token que nunca expira. Não apagar, é a trava contra rodar de novo. */
export const MARKER_TOKEN = 'system:launch-reset';
export const MARKER_EXPIRES = new Date('9999-12-31T00:00:00Z');

export class ResetBlockedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ResetBlockedError';
  }
}

/** Banners de contas Ads: o que o reset apaga. */
export const adBanner = { adAccountId: { not: null } };
/** Banners institucionais (sem conta Ads). */
export const houseBanner = { adAccountId: null };
/** Institucionais com pagamento registrado: nada deles é apagado nem zerado (cobranças, impressões, gasto). */
const houseWithPayments = { adAccountId: null, payments: { some: {} } };
/** Banners cujas cobranças, impressões e cadastros o reset apaga. */
export const wipedBannerScope = { banner: { NOT: houseWithPayments } };

/** Pendente e falho são "não concluído": a mudança entre os dois (webhook de sessão expirada) não é novidade. */
const statusClass = (status) => (status === 'PENDING' || status === 'FAILED' ? 'OPEN' : status);
export const paymentKey = (payment) => `${payment.id}:${statusClass(payment.status)}`;
export const isSettled = (payment) => payment.status === 'PAID' || payment.status === 'REFUNDED';
export const referenceOf = (payment) => payment.providerPaymentId || payment.providerSessionId;

/** Só teste e cortesia podem sumir. */
export const isBlockingMode = (mode) => mode === 'PRODUÇÃO' || mode === 'não verificado';

const paymentSelect = { id: true, status: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true, paidAt: true, createdAt: true };
const bannerSelect = { id: true, name: true, headline: true, createdById: true, campaignStatus: true, spentCents: true, adAccount: { select: { name: true } } };

export function createLaunchReset({ prisma, stripe, log = console.log }) {
  /** Mesma regra de lib/ads/payment-mode.ts. */
  async function paymentMode(payment) {
    if (payment.provider === 'COURTESY') return 'cortesia';
    const ids = [payment.providerSessionId, payment.providerPaymentId].filter(Boolean);
    if (ids.some((id) => id.startsWith('cs_live_'))) return 'PRODUÇÃO';
    if (ids.some((id) => id.startsWith('cs_test_'))) return 'teste';
    const intentId = ids.find((id) => id.startsWith('pi_'));
    if (!intentId || !stripe) return 'não verificado';
    try {
      const intent = await stripe.paymentIntents.retrieve(intentId, undefined, { timeout: 8_000 });
      return intent.livemode ? 'PRODUÇÃO' : 'teste';
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/exists in live mode/i.test(message)) return 'PRODUÇÃO';
      if (/exists in test mode/i.test(message)) return 'teste';
      return 'não verificado';
    }
  }

  /** Pagamentos que o reset apagaria. */
  const paymentQuery = (db) => db.adPayment.findMany({ where: { banner: adBanner }, orderBy: { createdAt: 'asc' }, select: paymentSelect });

  /**
   * Pagamento que ficou como não concluído aqui pode ter sido pago lá (webhook perdido). Devolve o motivo de
   * bloqueio, ou null quando o Stripe diz que não houve cobrança.
   */
  async function openPaymentProblem(payment) {
    if (payment.provider !== 'STRIPE' || !referenceOf(payment)) return null;
    const mode = await paymentMode(payment);
    if (mode === 'teste') return null;
    if (!stripe) return `origem ${mode}, sem chave do Stripe para conferir`;
    try {
      if (payment.providerSessionId) {
        const checkout = await stripe.checkout.sessions.retrieve(payment.providerSessionId, undefined, { timeout: 8_000 });
        if (!checkout.livemode) return null;
        return checkout.status === 'complete' || checkout.payment_status === 'paid' ? 'PAGO em produção no Stripe' : null;
      }
      const intent = await stripe.paymentIntents.retrieve(payment.providerPaymentId, undefined, { timeout: 8_000 });
      if (!intent.livemode) return null;
      return ['succeeded', 'processing', 'requires_capture'].includes(intent.status) ? 'PAGO em produção no Stripe' : null;
    } catch {
      return 'não foi possível conferir no Stripe';
    }
  }

  /** Pagamentos em aberto no Stripe que poderiam ser pagos depois do reset (modo teste não move dinheiro). */
  async function checkoutsToClose(payments) {
    const targets = [];
    for (const payment of payments) {
      if (isSettled(payment) || payment.provider !== 'STRIPE' || !referenceOf(payment)) continue;
      if ((await paymentMode(payment)) === 'teste') continue;
      targets.push({ payment, reference: payment.providerSessionId || payment.providerPaymentId, isSession: Boolean(payment.providerSessionId) });
    }
    return targets;
  }

  async function inspect(target) {
    try {
      if (target.isSession) {
        const checkout = await stripe.checkout.sessions.retrieve(target.reference, undefined, { timeout: 8_000 });
        if (checkout.status === 'expired') return { ...target, state: 'closed' };
        // "complete" inclui o que já foi pago e o que está aguardando compensação.
        if (checkout.status !== 'open' || checkout.payment_status === 'paid') return { ...target, state: 'paid' };
        return { ...target, state: 'open', close: () => stripe.checkout.sessions.expire(target.reference, undefined, { timeout: 8_000 }) };
      }
      const intent = await stripe.paymentIntents.retrieve(target.reference, undefined, { timeout: 8_000 });
      if (intent.status === 'canceled') return { ...target, state: 'closed' };
      if (['succeeded', 'processing', 'requires_capture'].includes(intent.status)) return { ...target, state: 'paid' };
      return { ...target, state: 'open', close: () => stripe.paymentIntents.cancel(target.reference, undefined, { timeout: 8_000 }) };
    } catch {
      return { ...target, state: 'error' };
    }
  }

  /**
   * Encerra no Stripe o que ainda poderia ser pago, ANTES de apagar. Primeiro consulta tudo (se algo já foi
   * pago, ou não puder ser conferido, nada é encerrado e o reset aborta); depois expira ou cancela. Se algum
   * não puder ser encerrado, aborta sem apagar nada. Devolve quantos foram encerrados.
   */
  async function closeOpenCheckouts(payments) {
    const targets = await checkoutsToClose(payments);
    if (!targets.length) return 0;
    if (!stripe) throw new ResetBlockedError(`${targets.length} pagamento(s) em aberto em produção e nenhuma chave do Stripe para encerrá-los.`);
    const inspections = [];
    for (const target of targets) inspections.push(await inspect(target));
    const paid = inspections.filter((item) => item.state === 'paid');
    if (paid.length) throw new ResetBlockedError(`Já pago ou em processamento no Stripe: ${paid.map((item) => item.reference).join(', ')}. Nada foi apagado.`);
    const unknown = inspections.filter((item) => item.state === 'error');
    if (unknown.length) throw new ResetBlockedError(`Não foi possível conferir no Stripe: ${unknown.map((item) => item.reference).join(', ')}. Nada foi apagado.`);
    const open = inspections.filter((item) => item.state === 'open');
    const failed = [];
    for (const item of open) {
      try {
        await item.close();
      } catch {
        failed.push(item.reference);
      }
    }
    if (failed.length) throw new ResetBlockedError(`Não foi possível encerrar no Stripe: ${failed.join(', ')}. Nada foi apagado.`);
    return open.length;
  }

  async function report() {
    const count = (model, where) => prisma[model].count(where ? { where } : undefined);
    const rows = [
      ['Banner (de contas Ads)', await count('banner', adBanner), await count('banner')],
      ['AdPayment', await count('adPayment', { banner: adBanner }), await count('adPayment')],
      // Registro financeiro: só as linhas de TESTE saem. As de produção nunca (e pagamento de produção já bloqueia o reset).
      ['PaymentRecord (teste)', await count('paymentRecord', { mode: 'test' }), await count('paymentRecord')],
      ['AdCharge', await count('adCharge', wipedBannerScope), await count('adCharge')],
      ['AdImpression', await count('adImpression', wipedBannerScope), await count('adImpression')],
      ['BannerRegistration', await count('bannerRegistration', wipedBannerScope), await count('bannerRegistration')],
      ['AdNotification', await count('adNotification'), await count('adNotification')],
      ['AdCouponRedemption', await count('adCouponRedemption'), await count('adCouponRedemption')],
      ['AnalyticsEvent', await count('analyticsEvent'), await count('analyticsEvent')],
    ];
    log('\n== Apagar (linhas a apagar / total na tabela) ==');
    for (const [name, remove, total] of rows) log(`  ${name.padEnd(24)} ${String(remove).padStart(7)} / ${total}`);

    const removed = await prisma.banner.findMany({ where: adBanner, orderBy: { createdAt: 'asc' }, select: bannerSelect });
    const kept = await prisma.banner.findMany({ where: houseBanner, orderBy: { createdAt: 'asc' }, select: { ...bannerSelect, _count: { select: { payments: true } } } });
    log(`\n== Banners que serão APAGADOS (${removed.length}) ==`);
    for (const banner of removed) log(`  - ${banner.headline || banner.name}  [conta: ${banner.adAccount?.name}; ${banner.campaignStatus}]  ${banner.id}`);
    log(`\n== Banners institucionais MANTIDOS (${kept.length}) ==`);
    for (const banner of kept) {
      const advertiser = banner.createdById ? '  ATENÇÃO: sem conta Ads, mas tem anunciante; confira se é institucional' : '';
      const payments = banner._count.payments;
      const note = payments
        ? `${payments} pagamento(s): cobranças, impressões e gasto (${banner.spentCents}) ficam como estão`
        : `gasto atual: ${banner.spentCents}, voltando a zero, com cobranças e impressões apagadas`;
      log(`  - ${banner.headline || banner.name}  [${note}]  ${banner.id}${advertiser}`);
    }

    // Pagamentos de institucionais: não são apagados, mas precisam aparecer e ser de teste.
    const housePayments = await prisma.adPayment.findMany({ where: { banner: houseBanner }, orderBy: { createdAt: 'asc' }, select: { ...paymentSelect, banner: { select: { id: true, name: true, headline: true } } } });
    const houseBlockers = [];
    if (housePayments.length) {
      log(`\n== Pagamentos de banners institucionais (${housePayments.length}): NÃO serão apagados, e as cobranças e impressões desses banners ficam ==`);
      for (const payment of housePayments) {
        const mode = await paymentMode(payment);
        log(`  - ${(payment.amountCents / 100).toFixed(2)} ${payment.currency}  ${payment.status.padEnd(8)} ${mode.padEnd(14)} ${referenceOf(payment) || '-'}  banner: ${payment.banner.headline || payment.banner.name}`);
        if (isSettled(payment) && mode === 'PRODUÇÃO') houseBlockers.push({ payment, reason: 'pagamento de produção em banner institucional' });
      }
    }

    // Campanha marcada como paga sem nenhum registro de pagamento: pode ser cupom, ou um dado que não dá para provar que é de teste.
    const paidWithoutPayment = await prisma.banner.findMany({
      where: { paymentStatus: 'PAID', payments: { none: {} } },
      orderBy: { createdAt: 'asc' },
      select: bannerSelect,
    });
    const redeemed = new Set((await prisma.adCouponRedemption.findMany({ where: { bannerId: { in: paidWithoutPayment.map((banner) => banner.id) } }, select: { bannerId: true } })).map((row) => row.bannerId));
    const unexplained = [];
    if (paidWithoutPayment.length) {
      log(`\n== Banners PAGOS sem nenhum registro de pagamento (${paidWithoutPayment.length}) ==`);
      for (const banner of paidWithoutPayment) {
        const hasCoupon = redeemed.has(banner.id);
        const willBeDeleted = banner.adAccount !== null;
        log(`  - ${banner.headline || banner.name}  [${willBeDeleted ? 'será APAGADO' : 'institucional, mantido'}; ${hasCoupon ? 'coberto por cupom' : 'SEM cupom e SEM pagamento'}]  ${banner.id}`);
        if (willBeDeleted && !hasCoupon) unexplained.push(banner);
      }
    }

    const preserved = [
      ['Usuários', await count('user')], ['Negócios', await count('business')], ['Posts', await count('communityPost')],
      ['Eventos', await count('event')], ['Vagas', await count('job')], ['Moradias', await count('housing')],
      ['Grupos', await count('communityGroup')], ['Marketplace', await count('marketplaceItem')], ['Notícias', await count('newsArticle')],
      ['Contas Ads', await count('adAccount')], ['Lista de espera', await count('waitlistEntry')], ['Convites', await count('invite')],
      ['Planos de anúncio', await count('adPlanConfig')], ['Cupons', await count('adCoupon')], ['Regras de UTM', await count('utmRule')],
      ['Regiões', await count('region')],
    ];
    log('\n== Preservados (não são tocados) ==');
    log(`  ${preserved.map(([name, n]) => `${name}: ${n}`).join(' · ')}`);

    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { name: true, email: true } });
    log(`\n== Contas ADMIN (${admins.length}), confira se todas devem existir no lançamento ==`);
    for (const admin of admins) log(`  - ${admin.name || '(sem nome)'}  <${admin.email || 'sem e-mail'}>`);

    const payments = await paymentQuery(prisma);
    const paid = [];
    const blockers = [];
    for (const payment of payments) {
      if (isSettled(payment)) {
        const mode = await paymentMode(payment);
        paid.push({ ...payment, mode });
        if (isBlockingMode(mode)) blockers.push({ payment, reason: mode === 'PRODUÇÃO' ? 'pagamento de produção' : 'origem não verificada' });
      } else {
        const reason = await openPaymentProblem(payment);
        if (reason) blockers.push({ payment, reason });
      }
    }
    for (const item of houseBlockers) blockers.push(item);
    for (const banner of unexplained) blockers.push({ payment: { amountCents: 0, currency: 'usd', id: banner.id }, reason: 'campanha paga sem pagamento nem cupom registrado' });

    log(`\n== Pagamentos confirmados ou reembolsados que seriam apagados (${paid.length}) ==`);
    for (const payment of paid) {
      log(`  - ${(payment.amountCents / 100).toFixed(2)} ${payment.currency}  ${(payment.paidAt || payment.createdAt).toISOString().slice(0, 10)}  ${payment.status.padEnd(8)} ${payment.mode.padEnd(14)} ${referenceOf(payment) || '-'}`);
    }
    const open = payments.length - paid.length;
    if (open) log(`\n  ${open} pagamento(s) não concluído(s) serão apagados daqui.`);
    const toClose = await checkoutsToClose(payments);
    if (toClose.length) log(`  ${toClose.length} deles estão em aberto no Stripe (não são de teste) e serão EXPIRADOS ou cancelados antes de apagar.`);
    if (blockers.length) {
      log(`\n== BLOQUEIO: ${blockers.length} item(ns) impedem o reset ==`);
      for (const { payment, reason } of blockers) log(`  - ${(payment.amountCents / 100).toFixed(2)} ${payment.currency}  ${reason}  ${referenceOf(payment) || payment.id}`);
    }
    return { blockers, seen: new Set(payments.map(paymentKey)), openPayments: payments.filter((payment) => !isSettled(payment)) };
  }

  const readMarker = (db) => db.verificationToken.findUnique({ where: { token: MARKER_TOKEN } });

  async function wipe(seen, isolationLevel) {
    return prisma.$transaction(async (tx) => {
      // O marcador entra primeiro: o token é único, então duas execuções nunca passam juntas.
      if (await readMarker(tx)) throw new Error('O reset já foi executado neste banco.');
      await tx.verificationToken.create({ data: { identifier: `reset executado em ${new Date().toISOString()}`, token: MARKER_TOKEN, expires: MARKER_EXPIRES } });
      // Pagamento novo ou que mudou depois da conferência aborta tudo: ele não foi verificado.
      const unseen = (await paymentQuery(tx)).filter((payment) => !seen.has(paymentKey(payment)));
      if (unseen.length) throw new Error(`${unseen.length} pagamento(s) surgiram ou mudaram depois da conferência. Rode de novo.`);
      const result = {};
      result.AnalyticsEvent = (await tx.analyticsEvent.deleteMany({})).count;
      result.AdImpression = (await tx.adImpression.deleteMany({ where: wipedBannerScope })).count;
      result.AdCharge = (await tx.adCharge.deleteMany({ where: wipedBannerScope })).count;
      result.BannerRegistration = (await tx.bannerRegistration.deleteMany({ where: wipedBannerScope })).count;
      result.AdPayment = (await tx.adPayment.deleteMany({ where: { banner: adBanner } })).count;
      result.PaymentRecord = (await tx.paymentRecord.deleteMany({ where: { mode: 'test' } })).count;
      result.AdCouponRedemption = (await tx.adCouponRedemption.deleteMany({})).count;
      result.AdNotification = (await tx.adNotification.deleteMany({})).count;
      result.Banner = (await tx.banner.deleteMany({ where: adBanner })).count;
      result['Banners institucionais com gasto zerado'] = (await tx.banner.updateMany({ where: { ...houseBanner, payments: { none: {} }, spentCents: { not: 0 } }, data: { spentCents: 0 } })).count;
      return result;
    }, { maxWait: 15_000, timeout: 120_000, isolationLevel });
  }

  return { paymentMode, report, readMarker, closeOpenCheckouts, wipe };
}
