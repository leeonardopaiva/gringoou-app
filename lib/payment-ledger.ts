import { AdPaymentStatus, type Prisma } from '@prisma/client';
import { detectPaymentMode, type PaymentMode } from '@/lib/ads/payment-mode';

/**
 * Registro financeiro permanente (tabela PaymentRecord): uma linha por pagamento confirmado, sem chave
 * estrangeira, então continua existindo quando a campanha, a conta Ads, o negócio ou o usuário são excluídos.
 * O Stripe segue sendo a fonte da verdade; isto é a cópia para consulta e conferência.
 *
 * Só guarda o necessário: identificadores do provedor, valor, modo, status, datas, nome da campanha e da conta,
 * e nome/e-mail de quem pagou no momento do pagamento. Gravar é idempotente (chave: o id do AdPayment).
 * Cortesia (cupom, valor zero) não é dinheiro e não entra.
 */

type Db = Prisma.TransactionClient;
type Mode = PaymentMode;

/** Grava (ou atualiza o status de) o registro de um pagamento. Não faz nada se o pagamento ainda não foi confirmado. */
export async function recordPayment(db: Db, adPaymentId: string, hints: { mode?: Mode; livemode?: boolean } = {}) {
  const payment = await db.adPayment.findUnique({
    where: { id: adPaymentId },
    select: {
      id: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true,
      status: true, paidAt: true, createdAt: true, updatedAt: true,
      banner: { select: { name: true, headline: true, adAccount: { select: { id: true, name: true } }, createdBy: { select: { name: true, email: true } } } },
    },
  });
  if (!payment || payment.provider === 'COURTESY') return null;
  if (payment.status !== AdPaymentStatus.PAID && payment.status !== AdPaymentStatus.REFUNDED) return null;

  const detected = hints.livemode !== undefined ? (hints.livemode ? 'live' : 'test') : hints.mode ?? (await detectPaymentMode(payment, null));
  const refundedAt = payment.status === AdPaymentStatus.REFUNDED ? new Date() : null;
  const common = {
    provider: payment.provider,
    providerSessionId: payment.providerSessionId,
    providerPaymentId: payment.providerPaymentId,
    status: payment.status,
    amountCents: payment.amountCents,
    currency: payment.currency,
    paidAt: payment.paidAt ?? payment.createdAt,
  };

  const existing = await db.paymentRecord.findUnique({ where: { adPaymentId }, select: { id: true, mode: true, refundedAt: true } });
  if (existing) {
    return db.paymentRecord.update({
      where: { id: existing.id },
      data: {
        ...common,
        // Um modo já conhecido não volta a "unknown" por falta de informação.
        mode: detected === 'unknown' ? existing.mode : detected,
        refundedAt: payment.status === AdPaymentStatus.REFUNDED ? existing.refundedAt ?? refundedAt : null,
      },
      select: { id: true },
    });
  }
  return db.paymentRecord.create({
    data: {
      adPaymentId,
      ...common,
      mode: detected,
      refundedAt,
      campaignName: payment.banner.headline || payment.banner.name,
      adAccountId: payment.banner.adAccount?.id ?? null,
      adAccountName: payment.banner.adAccount?.name ?? null,
      payerName: payment.banner.createdBy?.name ?? null,
      payerEmail: payment.banner.createdBy?.email ?? null,
    },
    select: { id: true },
  });
}

/** Garante o registro de todos os pagamentos confirmados antes de apagá-los (a rede de segurança da exclusão). */
export async function recordPayments(db: Db, adPaymentIds: string[], modes: Map<string, Mode> = new Map()) {
  for (const id of adPaymentIds) await recordPayment(db, id, { mode: modes.get(id) });
}
