import type Stripe from 'stripe';

/** Recusa da exclusão por causa de pagamentos. `references` são os identificadores no provedor. */
export class PurgeBlockedError extends Error {
  readonly references: string[];

  constructor(code: string, references: string[] = []) {
    super(code);
    this.name = 'PurgeBlockedError';
    this.references = references;
  }
}

export type OpenPayment = { id: string; providerSessionId: string | null; providerPaymentId: string | null };

type Inspection =
  | { reference: string; state: 'closed' }
  | { reference: string; state: 'open'; close: () => Promise<unknown> }
  | { reference: string; state: 'paid' }
  | { reference: string; state: 'error' };

const requestOptions = { timeout: 5_000, maxNetworkRetries: 0 };
const BATCH = 5;

const inBatches = async <T, R>(items: T[], run: (item: T) => Promise<R>) => {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += BATCH) results.push(...await Promise.all(items.slice(start, start + BATCH).map(run)));
  return results;
};

const logFailure = (reference: string, error: unknown) => {
  console.error('Failed to close an open ad payment before a user deletion', { reference, message: error instanceof Error ? error.message : 'unknown' });
};

async function inspect(stripe: Stripe, reference: string, isSession: boolean): Promise<Inspection> {
  try {
    if (isSession) {
      const checkout = await stripe.checkout.sessions.retrieve(reference, undefined, requestOptions);
      if (checkout.status === 'expired') return { reference, state: 'closed' };
      // "complete" inclui o que já foi pago e o que está aguardando compensação.
      if (checkout.status !== 'open' || checkout.payment_status === 'paid') return { reference, state: 'paid' };
      return { reference, state: 'open', close: () => stripe.checkout.sessions.expire(reference, undefined, requestOptions) };
    }
    const intent = await stripe.paymentIntents.retrieve(reference, undefined, requestOptions);
    if (intent.status === 'canceled') return { reference, state: 'closed' };
    if (intent.status === 'succeeded' || intent.status === 'processing' || intent.status === 'requires_capture') return { reference, state: 'paid' };
    return { reference, state: 'open', close: () => stripe.paymentIntents.cancel(reference, undefined, requestOptions) };
  } catch (error) {
    logFailure(reference, error);
    return { reference, state: 'error' };
  }
}

/**
 * Encerra no Stripe o que ainda poderia ser pago, ANTES de apagar qualquer coisa. Primeiro consulta tudo
 * (se algo já foi pago, nada é encerrado), depois expira ou cancela. Só um pagamento já pago bloqueia a
 * exclusão; falha ao encerrar não bloqueia (o webhook cobre pagamento tardio). Devolve quantos foram encerrados.
 */
export async function closeOpenPayments(payments: OpenPayment[], stripe: Stripe | null) {
  const targets = payments.flatMap((payment) => {
    const reference = payment.providerSessionId ?? payment.providerPaymentId;
    return reference ? [{ reference, isSession: Boolean(payment.providerSessionId) }] : [];
  });
  if (!targets.length) return 0;
  // Sem Stripe configurado (ex.: ambiente local) não há como encerrar: o checkout só estava aberto, nada foi cobrado.
  if (!stripe) {
    console.warn('Stripe indisponível: checkouts em aberto não foram encerrados', { count: targets.length });
    return 0;
  }

  const inspections = await inBatches(targets, (target) => inspect(stripe, target.reference, target.isSession));
  const references = (state: Inspection['state']) => inspections.filter((item) => item.state === state).map((item) => item.reference);
  if (references('paid').length) throw new PurgeBlockedError('CHECKOUT_ALREADY_PAID', references('paid'));
  // Sessão que o Stripe não conhece (outra conta/modo) ou consulta que falhou: não bloqueia a exclusão.
  // Se alguém ainda pagar depois, o webhook registra o pagamento no financeiro (campanha apagada) para reembolso.
  if (references('error').length) console.warn('Checkouts não confirmados no Stripe (seguindo com a exclusão)', { references: references('error') });

  const open = inspections.flatMap((item) => (item.state === 'open' ? [item] : []));
  const failed = (await inBatches(open, async (item) => {
    try {
      await item.close();
      return null;
    } catch (error) {
      logFailure(item.reference, error);
      return item.reference;
    }
  })).filter((reference): reference is string => Boolean(reference));
  if (failed.length) console.warn('Checkouts que não puderam ser encerrados (seguindo com a exclusão)', { references: failed });
  return open.length - failed.length;
}
