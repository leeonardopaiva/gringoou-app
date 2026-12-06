import type Stripe from 'stripe';

/** Origem de um pagamento: teste ou produção no Stripe, cortesia (cupom) ou sem como confirmar. */
export type PaymentMode = 'test' | 'live' | 'courtesy' | 'unknown';

type PaymentIdentifiers = { provider: string; providerSessionId: string | null; providerPaymentId: string | null };

/** Só teste e cortesia podem sumir. Produção e origem não confirmada bloqueiam a exclusão. */
export const blocksDeletion = (mode: PaymentMode) => mode === 'live' || mode === 'unknown';

/**
 * Sessões de checkout dizem o modo no próprio identificador (cs_test_ / cs_live_). PaymentIntents (pi_)
 * não dizem: é preciso perguntar ao Stripe. Sem resposta confiável, o modo fica "unknown".
 */
export async function detectPaymentMode(payment: PaymentIdentifiers, stripe: Stripe | null): Promise<PaymentMode> {
  if (payment.provider === 'COURTESY') return 'courtesy';
  const ids = [payment.providerSessionId, payment.providerPaymentId].filter((id): id is string => Boolean(id));
  if (ids.some((id) => id.startsWith('cs_live_'))) return 'live';
  if (ids.some((id) => id.startsWith('cs_test_'))) return 'test';

  const intentId = ids.find((id) => id.startsWith('pi_'));
  if (!intentId || !stripe) return 'unknown';
  try {
    const intent = await stripe.paymentIntents.retrieve(intentId, undefined, { timeout: 5_000, maxNetworkRetries: 0 });
    return intent.livemode ? 'live' : 'test';
  } catch (error) {
    // Chave de um modo consultando objeto do outro: o próprio Stripe informa onde ele existe.
    const message = error instanceof Error ? error.message : '';
    if (/exists in live mode/i.test(message)) return 'live';
    if (/exists in test mode/i.test(message)) return 'test';
    return 'unknown';
  }
}
