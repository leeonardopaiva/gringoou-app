'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { Alert, Card } from '@/components/ui';
import { useState } from 'react';
import { Gift } from 'lucide-react';
import { formatAdCurrency } from '@/lib/ads/contracts';
import { useAdPlans } from '@/hooks/useAdPlans';
import type { AdWizardData } from '@/lib/ads/validation';
import { getUserErrorMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

export const AD_PAYMENT_FORM_ID = 'ad-payment-form';
const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? '';
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

function PaymentForm({ campaignId, onProcessing, onSuccess, onError }: { campaignId?: string; onProcessing: (value: boolean) => void; onSuccess: () => void; onError: (message: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();

  return (
    <form
      id={AD_PAYMENT_FORM_ID}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!stripe || !elements) return;
        onProcessing(true);
        onError('');
        const result = await stripe.confirmPayment({
          elements,
          confirmParams: {
            return_url: `${window.location.origin}/ads/anuncio-em-analise${campaignId ? `?campaign=${encodeURIComponent(campaignId)}` : ''}`,
          },
          redirect: 'if_required',
        });
        onProcessing(false);
        if (result.error) return onError(getUserErrorMessage(result.error, 'Não foi possível confirmar o pagamento.'));
        if (result.paymentIntent?.status === 'succeeded' || result.paymentIntent?.status === 'processing') onSuccess();
      }}
    >
      <PaymentElement options={{ layout: 'tabs' }} />
    </form>
  );
}

export function CheckoutStep({ state, clientSecret, error, onProcessing, onSuccess, onError, onRedeemCoupon, appliedCoupon }: { appliedCoupon: { code: string; discountCents: number; payCents: number } | null; onRedeemCoupon: (code: string) => Promise<string | null>; state: AdWizardData; clientSecret: string | null; error: string | null; onProcessing: (value: boolean) => void; onSuccess: () => void; onError: (message: string) => void }) {
  const { tx } = useLanguage();
  const plans = useAdPlans();
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const planInfo = plans?.find((item) => item.plan === state.plan);
  if (!state.plan || !state.durationMonths || !planInfo) return null;
  const amount = planInfo.monthlyPriceCents * state.durationMonths;

  return (
    <Card className="rounded-3xl border border-slate-200 p-5 shadow-sm sm:p-7">
      <div className="mb-6 flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#078cf5] text-xs font-bold text-white">4</span><Card.Title className="text-[17px]">{tx('Checkout')}</Card.Title></div>
      <div className="grid gap-5 lg:grid-cols-2">
      <Card className="border border-slate-200 bg-wash-4 shadow-none">
        <Card.Title>{tx('Resumo do contrato')}</Card.Title>
        <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-surface px-5">
          {[['Plano', planInfo.name], ['Vigência', `${state.durationMonths} ${state.durationMonths === 1 ? tx('mês') : tx('meses')}`], ['Região', state.regionKey]].map(([label, value]) => <div key={label} className="flex items-center justify-between gap-4 py-3.5 text-body-sm"><span className="text-muted-foreground">{tx(label)}</span><strong className="text-right text-text">{value}</strong></div>)}
        </div>
        <div className="mt-5 rounded-2xl bg-[#eaf5ff] p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-[#176daa]">{tx('Total em dólar americano')}</p>
          {appliedCoupon ? (
            <div className="mt-1 space-y-1">
              <p className="text-sm text-slate-500 line-through">{formatAdCurrency(amount)}</p>
              <p className="text-xs font-semibold text-emerald-700">{tx('Crédito do cupom')} {appliedCoupon.code}: −{formatAdCurrency(appliedCoupon.discountCents)}</p>
              <p className="text-4xl font-extrabold tracking-tight text-[#0787f9]">{formatAdCurrency(appliedCoupon.payCents)}</p>
            </div>
          ) : <p className="mt-1 text-4xl font-extrabold tracking-tight text-[#0787f9]">{formatAdCurrency(amount)}</p>}
          <p className="mt-2 text-xs leading-5 text-slate-500">{tx('Valor calculado e validado no servidor. A campanha segue para análise depois da confirmação do pagamento.')}</p>
        </div>
        <div className="mt-4 rounded-2xl border border-border bg-surface p-4">
          <p className="text-sm font-bold text-text">{tx('O que acontece depois de pagar')}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">{tx('Depois do pagamento, o anúncio passa pela análise da equipe do Gringoou e só começa a ser exibido depois de aprovado.')}</p>
        </div>
      </Card>
      <Card className="self-start border border-slate-200 bg-wash-4 shadow-none">
        <div className="mb-5 rounded-2xl border border-slate-200 bg-surface p-4">
          {couponOpen ? (
            <form
              className="space-y-2"
              onSubmit={async (event) => {
                event.preventDefault();
                setCouponBusy(true);
                setCouponError(null);
                const message = await onRedeemCoupon(couponCode.trim());
                setCouponBusy(false);
                if (message) setCouponError(message);
              }}
            >
              <label className="block text-xs font-bold text-slate-500">{tx('Código do cupom')}
                <div className="mt-1 flex gap-2">
                  <input value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm outline-none focus:border-[#078cf5]" autoFocus />
                  <button type="submit" disabled={couponBusy || couponCode.trim().length < 4} className="shrink-0 rounded-xl bg-[#078cf5] px-4 text-sm font-bold text-white disabled:opacity-50">{couponBusy ? tx('Aplicando...') : tx('Aplicar')}</button>
                </div>
              </label>
              {couponError ? <p className="text-xs font-medium text-red-600">{couponError}</p> : null}
              <p className="text-[11px] text-slate-400">{tx('Cortesia libera a campanha sem cobrança; crédito promocional abate do valor do pacote.')}</p>
            </form>
          ) : (
            <button type="button" onClick={() => setCouponOpen(true)} className="inline-flex items-center gap-2 text-sm font-semibold text-[#078cf5] hover:underline"><Gift size={16} /> {tx('Tenho um cupom')}</button>
          )}
        </div>
        <div className="flex items-center gap-2"><ShieldCheck size={20} className="text-emerald-600" /><Card.Title>{tx('Pagamento seguro')}</Card.Title></div>
        <Card.Description className="mb-5 mt-1">{tx('Seus dados de cartão são processados diretamente pelo provedor de pagamento.')}</Card.Description>
        {!publishableKey ? <Alert tone="erro" title={tx('Stripe não configurado')} description={tx('Configure NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY.')} /> : null}
        {error ? <Alert className="mb-4" tone="erro" title={tx('Falha no pagamento')} description={error} /> : null}
        {stripePromise && clientSecret ? (
          <Elements stripe={stripePromise} options={{ clientSecret, locale: 'pt-BR', appearance: { theme: 'stripe', variables: { colorPrimary: '#6d28d9', borderRadius: '16px' } } }}>
            <PaymentForm
              campaignId={state.draftId}
              onProcessing={onProcessing}
              onSuccess={onSuccess}
              onError={onError}
            />
          </Elements>
        ) : publishableKey ? <p className="text-body-sm text-muted-foreground">{tx('Preparando formulário de pagamento...')}</p> : null}
        <div className="mt-5 flex items-center gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500"><LockKeyhole size={14} /> {tx('Dados criptografados e protegidos pelo provedor de pagamento.')}</div>
      </Card>
      </div>
    </Card>
  );
}
