'use client';

import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { Button, ConfirmModal, Skeleton } from '@/components/ui';
import { useToast } from '@/components/feedback/ToastProvider';
import { adCreativeStepSchema, adGoalStepSchema, adReachStepSchema, type AdWizardData } from '@/lib/ads/validation';
import { CheckoutStep, AD_PAYMENT_FORM_ID } from './steps/CheckoutStep';
import { CreativeStep } from './steps/CreativeStep';
import { GoalStep } from './steps/GoalStep';
import { ReachAndPlanStep } from './steps/ReachAndPlanStep';
import type { AdFieldErrors } from './types';
import { WizardStepper } from './WizardStepper';
import { useAdAccount } from './AdAccountProvider';
import { formatAdCurrency } from '@/lib/ads/contracts';
import { useAdPlans } from '@/hooks/useAdPlans';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

const LEGACY_STORAGE_KEY = 'gringoou:ad-wizard-draft';
const STORAGE_KEY_PREFIX = 'gringoou:ad-wizard-draft';
const STEPS = ['Objetivo', 'Criativo', 'Alcance', 'Checkout'];

const initialState: AdWizardData = {
  step: 1,
  headline: '',
  description: '',
  imageUrl: '',
  ctaLabel: 'Saiba mais',
  destination: '',
  regionKey: '',
};

type Action =
  | { type: 'PATCH'; payload: Partial<AdWizardData> }
  | { type: 'STEP'; payload: AdWizardData['step'] }
  | { type: 'HYDRATE'; payload: AdWizardData }
  | { type: 'RESET' };

const reducer = (state: AdWizardData, action: Action): AdWizardData => {
  if (action.type === 'PATCH') return { ...state, ...action.payload };
  if (action.type === 'STEP') return { ...state, step: action.payload };
  if (action.type === 'RESET') return { ...initialState };
  return { ...initialState, ...action.payload };
};

const getErrors = (issues: Array<{ path: PropertyKey[]; message: string }>) =>
  issues.reduce<AdFieldErrors>((errors, issue) => {
    const field = issue.path[0] as keyof AdWizardData;
    if (field && !errors[field]) errors[field] = issue.message;
    return errors;
  }, {});

export const AdWizard: React.FC = () => {
  const { tx, language } = useLanguage();
  const router = useRouter();
  const { account, loading: accountLoading, setAccountSwitchLocked } = useAdAccount();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [hydratedAccountId, setHydratedAccountId] = useState<string | null>(null);
  const [errors, setErrors] = useState<AdFieldErrors>({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentSubmitted, setPaymentSubmitted] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountCents: number; payCents: number } | null>(null);
  const [courtesyApplied, setCourtesyApplied] = useState(false);
  const checkoutKeyRef = useRef<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const { showToast } = useToast();
  const adPlans = useAdPlans();
  const selectedPlan = adPlans?.find((item) => item.plan === state.plan);
  const checkoutAmount = appliedCoupon ? appliedCoupon.payCents : selectedPlan && state.durationMonths ? selectedPlan.monthlyPriceCents * state.durationMonths : 0;
  const canPay = account?.role === 'BUSINESS_ADMIN';
  const businessApproved = account?.businessStatus === 'PUBLISHED';
  const storageKey = account?.id ? `${STORAGE_KEY_PREFIX}:${account.id}` : null;
  const hydrated = Boolean(account?.id && hydratedAccountId === account.id);

  useEffect(() => {
    if (!account?.id) {
      setHydratedAccountId(null);
      return;
    }
    let cancelled = false;
    const accountId = account.id;
    const nextStorageKey = `${STORAGE_KEY_PREFIX}:${accountId}`;

    const hydrateDraft = async () => {
      setHydratedAccountId(null);
      dispatch({ type: 'RESET' });
      setErrors({});
      setRequestError(null);
      setClientSecret(null);
      setPaymentSubmitted(false);
      setPaymentProcessing(false);
      checkoutKeyRef.current = null;

      let localDraft: (AdWizardData & { bannerId?: string }) | null = null;
      try {
        sessionStorage.removeItem(LEGACY_STORAGE_KEY);
        const stored = sessionStorage.getItem(nextStorageKey);
        if (stored) localDraft = JSON.parse(stored) as AdWizardData & { bannerId?: string };
      } catch {
        sessionStorage.removeItem(nextStorageKey);
      }

      try {
        const wantedDraft = new URLSearchParams(window.location.search).get('draft');
        const response = await fetch(`/api/banners/draft?adAccountId=${encodeURIComponent(accountId)}${wantedDraft ? `&bannerId=${encodeURIComponent(wantedDraft)}` : ''}`, { cache: 'no-store' });
        const payload = await response.json().catch(() => null);
        if (!cancelled && response.ok && payload?.draft) {
          const serverDraft = payload.draft as AdWizardData;
          const readyForCheckout = businessApproved && canPay && Boolean(serverDraft.plan && serverDraft.durationMonths && serverDraft.regionKey);
          dispatch({ type: 'HYDRATE', payload: { ...serverDraft, step: readyForCheckout ? 4 : 3 } });
          return;
        }
        if (!cancelled && localDraft) {
          dispatch({ type: 'HYDRATE', payload: { ...localDraft, draftId: localDraft.draftId ?? localDraft.bannerId } });
        }
      } catch {
        if (!cancelled && localDraft) {
          dispatch({ type: 'HYDRATE', payload: { ...localDraft, draftId: localDraft.draftId ?? localDraft.bannerId } });
        }
      } finally {
        if (!cancelled) setHydratedAccountId(accountId);
      }
    };

    void hydrateDraft();
    return () => { cancelled = true; };
  }, [account?.id, businessApproved, canPay]);

  useEffect(() => {
    if (hydrated && storageKey) sessionStorage.setItem(storageKey, JSON.stringify(state));
  }, [hydrated, state, storageKey]);

  useEffect(() => {
    setAccountSwitchLocked(paymentProcessing);
    return () => setAccountSwitchLocked(false);
  }, [paymentProcessing, setAccountSwitchLocked]);

  const patch = (payload: Partial<AdWizardData>) => {
    dispatch({ type: 'PATCH', payload });
    setErrors((current) => {
      const next = { ...current };
      Object.keys(payload).forEach((key) => delete next[key as keyof AdWizardData]);
      return next;
    });
    setRequestError(null);
  };

  const saveDraft = useCallback(async (showSuccess = false) => {
    const creative = adCreativeStepSchema.safeParse(state);
    if (!creative.success) {
      setErrors(getErrors(creative.error.issues));
      return null;
    }

    setSaving(true);
    setRequestError(null);
    try {
      const response = await fetch('/api/banners/draft', {
        method: state.draftId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...state, bannerId: state.draftId, adAccountId: account?.id }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível salvar o rascunho.'));
      const draftId = payload.banner.id as string;
      dispatch({ type: 'PATCH', payload: { draftId } });
      if (showSuccess) showToast(tx('Rascunho salvo.'), 'success');
      return draftId;
    } catch (error) {
      const message = getUserErrorMessage(error, 'Não foi possível salvar o rascunho.');
      setRequestError(message);
      if (showSuccess) showToast(message, 'error');
      return null;
    } finally {
      setSaving(false);
    }
  }, [account?.id, showToast, state]);

  const redeemCoupon = useCallback(async (code: string) => {
    if (!state.draftId || !account?.id || !state.plan) return 'Rascunho não encontrado. Volte e salve a campanha.';
    try {
      const check = await fetch('/api/ads/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ couponCode: code, plan: state.plan, adAccountId: account.id }),
      });
      const checked = await check.json().catch(() => null);
      if (!check.ok) return checked?.error ?? 'Cupom inválido.';
      if (!checked.full) {
        // Crédito parcial: refaz o pagamento só com o valor restante.
        setAppliedCoupon({ code: code.toUpperCase(), discountCents: checked.discountCents, payCents: checked.payCents });
        setClientSecret(null);
        checkoutKeyRef.current = null;
        showToast(tx('Cupom aplicado. O valor do pagamento foi reduzido.'), 'success');
        return null;
      }
      checkoutKeyRef.current ??= `ad-payment-${state.draftId}-${crypto.randomUUID()}`;
      const response = await fetch('/api/ads/coupons/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...state, bannerId: state.draftId, adAccountId: account.id, idempotencyKey: checkoutKeyRef.current, couponCode: code }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) return sanitizeUserMessage(payload?.error, 'Não foi possível aplicar o cupom.');
      setCourtesyApplied(true);
      setPaymentSubmitted(true);
      if (storageKey) sessionStorage.removeItem(storageKey);
      showToast(tx('Cortesia aplicada!'), 'success');
      router.replace(`/ads/anuncio-em-analise?campaign=${encodeURIComponent(state.draftId)}`);
      return null;
    } catch {
      return 'Não foi possível aplicar o cupom agora. Tente novamente.';
    }
  }, [account?.id, router, showToast, state, storageKey]);

  const preparePayment = useCallback(async (draftId: string) => {
    if (!state.plan || !state.durationMonths || !businessApproved) return false;
    setSaving(true);
    setRequestError(null);
    checkoutKeyRef.current ??= `ad-payment-${draftId}-${crypto.randomUUID()}`;
    try {
      const response = await fetch('/api/ads/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...state, bannerId: draftId, adAccountId: account?.id, idempotencyKey: checkoutKeyRef.current, couponCode: appliedCoupon?.code }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível preparar o pagamento.'));
      if (!payload?.clientSecret) throw new Error('O Stripe não retornou o client secret.');
      setClientSecret(payload.clientSecret);
      return true;
    } catch (error) {
      setRequestError(getUserErrorMessage(error, 'Não foi possível preparar o pagamento.'));
      return false;
    } finally {
      setSaving(false);
    }
  }, [account?.id, appliedCoupon?.code, businessApproved, state]);

  useEffect(() => {
    if (hydrated && canPay && businessApproved && state.step === 4 && state.draftId && !clientSecret && !paymentSubmitted) {
      void preparePayment(state.draftId);
    }
  }, [businessApproved, canPay, clientSecret, hydrated, paymentSubmitted, preparePayment, state.draftId, state.step]);

  const nextStep = async () => {
    if (state.step === 1) {
      const parsed = adGoalStepSchema.safeParse(state);
      if (!parsed.success) return setErrors(getErrors(parsed.error.issues));
      dispatch({ type: 'STEP', payload: 2 });
      return;
    }
    if (state.step === 2) {
      const parsed = adCreativeStepSchema.safeParse(state);
      if (!parsed.success) return setErrors(getErrors(parsed.error.issues));
      if (await saveDraft()) dispatch({ type: 'STEP', payload: 3 });
      return;
    }
    if (state.step === 3) {
      const parsed = adReachStepSchema.safeParse(state);
      if (!parsed.success) return setErrors(getErrors(parsed.error.issues));
      const draftId = await saveDraft();
      if (!draftId) return;
      if (!businessApproved) {
        showToast(tx('Rascunho salvo. Após a aprovação da página, você continuará pelo checkout.'), 'success');
        return;
      }
      if (!canPay) {
        setRequestError('Rascunho salvo. Apenas o administrador principal da conta pode concluir o pagamento.');
        return;
      }
      dispatch({ type: 'STEP', payload: 4 });
      await preparePayment(draftId);
    }
  };

  const startNewCampaign = () => {
    if (storageKey) sessionStorage.removeItem(storageKey);
    checkoutKeyRef.current = null;
    setClientSecret(null);
    setAppliedCoupon(null);
    setCourtesyApplied(false);
    setPaymentSubmitted(false);
    setPaymentProcessing(false);
    setRequestError(null);
    setErrors({});
    dispatch({ type: 'RESET' });
  };

  const discardDraft = async () => {
    if (!state.draftId) return;
    setDiscarding(true);
    try {
      const response = await fetch(`/api/ads/${state.draftId}/discard`, { method: 'POST' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível descartar o rascunho.'));
      setDiscardOpen(false);
      startNewCampaign();
      router.replace('/ads/wizard');
      showToast(tx('Rascunho descartado.'), 'success');
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível descartar o rascunho.'), 'error');
    } finally {
      setDiscarding(false);
    }
  };

  if (accountLoading || !account || !hydrated) {
    return <div className="mx-auto max-w-[1080px] space-y-4 rounded-3xl border border-slate-200 bg-surface p-8" role="status" aria-label={tx('Carregando conta comercial')}><Skeleton className="h-6 w-48" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-40 w-full" /></div>;
  }

  if (!account.businessId) {
    return (
      <div className="mx-auto max-w-[720px] rounded-3xl border border-slate-200 bg-surface p-6 shadow-sm sm:p-8">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-brand-500">{tx('Antes de anunciar')}</p>
        <h1 className="mt-2 text-2xl font-extrabold text-ink">{tx('Ative a página do seu negócio')}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{tx('Revise os dados públicos de')} <strong>{account.name}</strong>{tx('. A página será vinculada a esta conta Ads e enviada para aprovação.')}</p>
        <Button className="mt-6" onClick={() => router.push(`/businesses?create=1&adAccountId=${encodeURIComponent(account.id)}`)}>{tx('Criar página do negócio')}</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1160px] pb-28">
      {!businessApproved ? <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{tx('Página em análise. Você pode montar e salvar o rascunho agora; checkout e publicação serão liberados após a aprovação.')}</div> : null}
      <header className="mb-8">
        <p className="text-[10px] font-bold text-slate-400">{tx('Criar Anúncio')}</p>
        <div className="mt-1 flex items-end justify-between gap-4">
          <h1 className="text-[28px] font-extrabold leading-tight text-ink">{tx('Novo Anúncio')}</h1>
          <div className="flex items-center gap-3">
            {state.draftId ? <span className="text-[10px] font-semibold text-slate-400">{tx('Rascunho salvo')}</span> : null}
            {state.draftId ? (
              <Button variant="secondary" size="sm" disabled={saving || paymentProcessing || discarding} iconLeft={<Trash2 size={15} />} onClick={() => setDiscardOpen(true)}>{tx('Descartar rascunho')}</Button>
            ) : state.step > 1 ? (
              <Button variant="secondary" size="sm" disabled={saving || paymentProcessing} iconLeft={<Plus size={15} />} onClick={startNewCampaign}>{tx('Recomeçar')}</Button>
            ) : null}
          </div>
        </div>
        <WizardStepper
          currentStep={state.step}
          steps={STEPS}
          className="mt-5"
          onStepClick={saving || paymentProcessing || paymentSubmitted ? undefined : (step) => dispatch({ type: 'STEP', payload: step as AdWizardData['step'] })}
        />
      </header>

      <ConfirmModal
        open={discardOpen}
        onClose={() => (discarding ? undefined : setDiscardOpen(false))}
        title={tx('Descartar rascunho?')}
        description={tx('Os dados desta campanha serão apagados do painel e você começa uma nova do zero. Nenhuma cobrança é feita.')}
        confirmLabel={tx('Descartar')}
        cancelLabel={tx('Manter rascunho')}
        destructive
        loading={discarding}
        onConfirm={() => void discardDraft()}
      />

      {requestError ? <div className="mb-5 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-body-sm text-red-700">{requestError}</div> : null}
      {paymentSubmitted ? <div className="mb-5 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-body-sm text-emerald-700">{courtesyApplied ? tx('Cortesia aplicada! Sua campanha foi enviada para moderação e começa a ser exibida depois da aprovação. Ao final do período, contrate um pacote pelo fluxo normal para continuar anunciando.') : tx('Pagamento recebido ou em processamento. A campanha será enviada para moderação assim que o pagamento for confirmado.')}</div> : null}

      {state.step === 1 ? <GoalStep state={state} errors={errors} patch={patch} /> : null}
      {state.step === 2 ? <CreativeStep state={state} errors={errors} patch={patch} /> : null}
      {state.step === 3 ? <ReachAndPlanStep state={state} errors={errors} patch={patch} /> : null}
      {state.step === 4 ? <CheckoutStep appliedCoupon={appliedCoupon} onRedeemCoupon={redeemCoupon} state={state} clientSecret={clientSecret} error={requestError} onProcessing={setPaymentProcessing} onError={setRequestError} onSuccess={() => {
        setPaymentSubmitted(true);
        if (storageKey) sessionStorage.removeItem(storageKey);
        showToast(tx('Pagamento enviado. Campanha aguardando moderação.'), 'success');
        router.replace(`/ads/anuncio-em-analise${state.draftId ? `?campaign=${encodeURIComponent(state.draftId)}` : ''}`);
      }} /> : null}

      <footer className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-wash-3/95 px-4 py-4 backdrop-blur md:left-[272px] md:px-9">
        <div className="mx-auto grid max-w-[1080px] grid-cols-3 items-center gap-3">
          <div><Button variant="ghost" disabled={state.step === 1 || saving || paymentProcessing} onClick={() => dispatch({ type: 'STEP', payload: Math.max(1, state.step - 1) as AdWizardData['step'] })}>{tx('Voltar')}</Button></div>
          <div className="flex justify-center">{state.step >= 2 && state.step < 4 ? <Button variant="ghost" loading={saving} onClick={() => void saveDraft(true)}>{tx('Salvar rascunho')}</Button> : null}</div>
          <div className="flex justify-end">{state.step < 4 ? <Button loading={saving} disabled={state.step === 1 && !state.goal} onClick={() => void nextStep()}>{state.step === 3 && !businessApproved ? tx('Salvar rascunho') : tx('Continuar')}</Button> : <Button type="submit" form={AD_PAYMENT_FORM_ID} loading={paymentProcessing || saving} disabled={!clientSecret || paymentSubmitted}>{tx('Pagar')} {formatAdCurrency(checkoutAmount, language)}</Button>}</div>
        </div>
      </footer>
    </div>
  );
};

export default AdWizard;
