import { AdModerationStatus, AdPaymentStatus } from '@prisma/client';
import type Stripe from 'stripe';
import { notifyCampaignEvent } from '@/lib/ads/notifications';
import { alertPaymentForDeletedCampaign } from '@/lib/ads/orphan-payment-alert';
import { getStripe } from '@/lib/ads/server';
import { recordPayment } from '@/lib/payment-ledger';
import { prisma } from '@/lib/prisma';

/**
 * Confirma um pagamento Stripe e envia a campanha para a fila de aprovação do admin.
 *
 * Regra: só um PaymentIntent com status `succeeded` avança. Pagamento negado, cancelado, pendente
 * ou com erro nunca muda a campanha. Idempotente: pode ser chamada pelo webhook e pela
 * reconciliação ao mesmo tempo, sem duplicar nada.
 */
export const confirmStripePayment = async (intent: Stripe.PaymentIntent) => {
  if (intent.status !== 'succeeded') {
    throw new Error(`Pagamento não concluído (status: ${intent.status}).`);
  }
  const bannerId = intent.metadata.bannerId;
  if (!bannerId || intent.currency.toLowerCase() !== 'usd') {
    throw new Error('Pagamento sem campanha ou moeda USD valida.');
  }

  const campaign = await prisma.banner.findUnique({
    where: { id: bannerId },
    select: { contractAmountCents: true },
  });
  // Campanha apagada (exclusão de usuário ou limpeza de dados): nada é recriado e o webhook não fica reenviando.
  const received = { livemode: intent.livemode, amountCents: intent.amount_received, currency: intent.currency };
  if (!campaign) {
    await ignoreDeletedCampaign(bannerId, intent.id, received);
    return;
  }
  if (campaign.contractAmountCents !== intent.amount_received) {
    throw new Error('Valor do pagamento divergente do contrato.');
  }

  const couponId = intent.metadata.couponId;
  const adAccountId = intent.metadata.adAccountId;
  let movedCount = 0;
  try {
    movedCount = await prisma.$transaction(async (tx) => {
      // O pagamento vem primeiro: a chave estrangeira garante que a campanha existe até o fim da transação.
      const saved = await tx.adPayment.upsert({
        where: { providerPaymentId: intent.id },
        update: { amountCents: intent.amount_received, currency: 'USD', status: AdPaymentStatus.PAID, paidAt: new Date() },
        create: {
          bannerId,
          provider: 'STRIPE',
          providerPaymentId: intent.id,
          amountCents: intent.amount_received,
          currency: 'USD',
          status: AdPaymentStatus.PAID,
          paidAt: new Date(),
        },
      });
      // Registro financeiro permanente, na mesma transação do pagamento.
      await recordPayment(tx, saved.id, { livemode: intent.livemode });
      if (couponId && adAccountId && (await tx.adCoupon.count({ where: { id: couponId } }))) {
        // skipDuplicates: já registrado (reenvio do webhook / reconciliação).
        await tx.adCouponRedemption.createMany({ data: [{ couponId, adAccountId, bannerId, userId: intent.metadata.userId || 'unknown' }], skipDuplicates: true });
      }
      const moved = await tx.banner.updateMany({
        where: { id: bannerId, paymentStatus: AdPaymentStatus.PENDING, moderationStatus: AdModerationStatus.DRAFT },
        data: {
          paymentStatus: AdPaymentStatus.PAID,
          moderationStatus: AdModerationStatus.PENDING_REVIEW,
          submittedAt: new Date(),
          isActive: false,
        },
      });
      return moved.count;
    });
  } catch (error) {
    if (await campaignExists(bannerId)) throw error;
    await ignoreDeletedCampaign(bannerId, intent.id, received);
    return;
  }
  // Só notifica quando esta chamada realmente moveu a campanha (evita e-mail duplicado).
  if (movedCount > 0) await notifyCampaignEvent(bannerId, 'PAYMENT_CONFIRMED');
};

export const campaignExists = async (bannerId: string) => (await prisma.banner.count({ where: { id: bannerId } })) > 0;

/** Nada é recriado. Se entrou dinheiro de verdade, os administradores são alertados. */
export const ignoreDeletedCampaign = async (bannerId: string, reference: string, payment: { livemode: boolean; amountCents: number; currency: string }) => {
  console.warn('Stripe event for a deleted ad campaign ignored.', { bannerId, reference });
  if (payment.livemode) await alertPaymentForDeletedCampaign({ bannerId, reference, amountCents: payment.amountCents, currency: payment.currency });
};

/** Marca o pagamento como falho. A campanha continua rascunho, sem avançar. */
export const markStripePaymentFailed = async (intentId: string, bannerId?: string | null) => {
  const { count } = await prisma.adPayment.updateMany({
    where: { providerPaymentId: intentId, status: AdPaymentStatus.PENDING },
    data: { status: AdPaymentStatus.FAILED },
  });
  if (count > 0 && bannerId) await notifyCampaignEvent(bannerId, 'PAYMENT_FAILED');
};

/**
 * Reconciliação: consulta o Stripe diretamente e aplica o resultado. Não depende do webhook ter
 * chegado (ex.: ambiente local sem `stripe listen`, atraso ou endpoint mal configurado).
 * Devolve o estado do pagamento da campanha.
 */
export type PaymentSyncResult = { state: 'paid' | 'failed' | 'pending'; detail: string };

export const syncCampaignPaymentDetailed = async (bannerId: string): Promise<PaymentSyncResult> => {
  const banner = await prisma.banner.findUnique({
    where: { id: bannerId },
    select: {
      paymentStatus: true,
      payments: { where: { provider: 'STRIPE' }, orderBy: { createdAt: 'desc' }, take: 1, select: { providerPaymentId: true, status: true } },
    },
  });
  if (!banner) return { state: 'pending', detail: 'Campanha não encontrada.' };
  if (banner.paymentStatus === AdPaymentStatus.PAID) return { state: 'paid', detail: 'Já confirmada.' };

  const payment = banner.payments[0];
  if (!payment?.providerPaymentId) return { state: 'pending', detail: 'Nenhum pagamento Stripe registrado para esta campanha.' };

  try {
    const intent = await getStripe().paymentIntents.retrieve(payment.providerPaymentId);
    if (intent.status === 'succeeded') {
      await confirmStripePayment(intent);
      return { state: 'paid', detail: 'Pagamento confirmado no Stripe.' };
    }
    if (intent.status === 'canceled' || (intent.status === 'requires_payment_method' && intent.last_payment_error)) {
      await markStripePaymentFailed(intent.id, bannerId);
      return { state: 'failed', detail: intent.last_payment_error?.message ?? `Pagamento ${intent.status}.` };
    }
    return { state: 'pending', detail: `Stripe informa status "${intent.status}".` };
  } catch (error) {
    console.error('Failed to reconcile Stripe payment:', error);
    const detail = error instanceof Error ? error.message : 'Erro ao consultar o Stripe.';
    return { state: payment.status === AdPaymentStatus.FAILED ? 'failed' : 'pending', detail };
  }
};

export const syncCampaignPayment = async (bannerId: string) => (await syncCampaignPaymentDetailed(bannerId)).state;
