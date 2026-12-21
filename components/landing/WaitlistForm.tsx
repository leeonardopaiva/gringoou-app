'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, LoaderCircle, LocateFixed } from 'lucide-react';
import { waitlistSchema } from '@/lib/waitlist';
import {
  hasWaitlistErrors,
  validateWaitlistFields,
  type WaitlistField,
  type WaitlistFieldErrors,
} from '@/lib/waitlist-form';
import { COUNTRY_CALLING_CODE_OPTIONS } from '@/lib/country-calling-codes';
import { sanitizeUserMessage } from '@/lib/user-error';
import { LANDING_SIGNIN_LINK_ENABLED, REFERRAL_INVITE_ENABLED } from '@/lib/landing-config';
import { BRAZIL_COUNTRY_NAME } from '@/lib/brazil-landing';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { Button, buttonClassName } from '@/components/ui/Button';
import { FieldError, FieldLabel, formFieldClassName } from '@/components/ui/FormField';
import { ReferralInviteForm } from './ReferralInviteForm';
import { CaptchaField, useSimpleCaptcha } from './useSimpleCaptcha';
import { maskPersonName } from '@/lib/input-masks';

export type WaitlistStatus = 'idle' | 'sending' | 'success';

export type WaitlistValues = { name: string; email: string; country: string; website: string };

export type WaitlistFormViewProps = {
  /** Prefixo dos ids dos campos (único por formulário na página). */
  idPrefix: string;
  values: WaitlistValues;
  onValueChange: (field: keyof WaitlistValues, value: string) => void;
  /** Erros por campo (validação). */
  fieldErrors: WaitlistFieldErrors;
  /** Erro geral do envio (rede, servidor, localização). */
  formError: string | null;
  status: WaitlistStatus;
  locating: boolean;
  onLocate: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  /** "Voltar para o início" na tela de sucesso. */
  onBackToStart: () => void;
  /** Força o visual de foco em um campo (só para o styleguide). */
  forcedFocus?: WaitlistField;
  /** Mostra o link "Já tem conta? Entrar" abaixo do cartão. */
  showSignInLink?: boolean;
  /** Mostra o convite a um amigo na tela de sucesso (some com "Agora não"). */
  showInvite?: boolean;
  /** Faz o cartão ocupar a altura do container e centraliza o conteúdo (padding vertical simétrico). Usado no hero. */
  fillHeight?: boolean;
  /** Troca o título do cartão e o texto do botão (versão Brasil). Já traduzidos. */
  title?: string;
  submitLabel?: string;
  /** Campo de captcha (versão Brasil), antes do botão. */
  captchaSlot?: React.ReactNode;
};

const FIELD_ORDER: WaitlistField[] = ['name', 'email', 'country'];

/**
 * Formulário de lista de espera, só apresentação: recebe estado e callbacks por props. É o que o styleguide
 * usa para mostrar cada estado (padrão, foco, erro, enviando, sucesso). Largura: o cartão reage à largura do
 * próprio container (container queries), então vale para o hero estreito e para a seção larga das páginas.
 */
export function WaitlistFormView({
  idPrefix,
  values,
  onValueChange,
  fieldErrors,
  formError,
  status,
  locating,
  onLocate,
  onSubmit,
  onBackToStart,
  forcedFocus,
  showSignInLink = false,
  showInvite = false,
  fillHeight = false,
  title,
  submitLabel,
  captchaSlot,
}: WaitlistFormViewProps) {
  const { tx } = useLanguage();
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const sending = status === 'sending';
  const fieldState = (field: WaitlistField) => (fieldErrors[field] ? 'error' : forcedFocus === field ? 'focus' : 'default');
  const errorId = (field: WaitlistField) => `${idPrefix}-${field}-error`;
  const describedBy = (field: WaitlistField) => (fieldErrors[field] ? errorId(field) : undefined);

  return (
    <div className={`@container w-full ${fillHeight ? 'flex h-full flex-col' : ''}`}>
      <div className={`mx-auto w-full max-w-[672px] rounded-[32px] bg-surface px-5 py-7 shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)] @md:px-10 @md:py-11 ${fillHeight ? 'flex flex-1 flex-col justify-center' : ''}`}>
        {status === 'success' ? (
          <div role="status" className="flex flex-col items-center gap-4 py-4 text-center">
            <span className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-strong">
              <Check size={32} aria-hidden="true" />
            </span>
            <h2 className="text-[26px] font-semibold leading-[1.2] tracking-normal text-ink-3 @md:text-[30px]">{tx('Você está na lista!')}</h2>
            <p className="max-w-[440px] text-balance text-base leading-[1.65] text-ink-5">
              {tx('Obrigado por querer fazer parte do Gringoou. Vamos avisar você por e-mail quando houver novidades sobre seu acesso.')}
            </p>
            <Link
              href="#topo"
              onClick={onBackToStart}
              className={buttonClassName('strong', 'xl', 'mt-2 h-[52px] w-full text-[15px]')}
            >
              {tx('Voltar para o início')}
            </Link>
            {showInvite && !inviteDismissed ? (
              <ReferralInviteForm className="mt-4 border-t border-line-soft pt-6" onDismiss={() => setInviteDismissed(true)} />
            ) : null}
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-2.5" aria-busy={sending}>
            <h2 className="mb-2 text-center text-2xl font-semibold leading-[1.2] tracking-normal text-ink-3 @md:text-[30px]">{title ?? tx('Entre na lista de espera')}</h2>

            {/* O seletor "Quero participar como" (SegmentedControl) volta quando o endpoint salvar o papel. */}

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor={`${idPrefix}-name`} className="sr-only">{tx('Nome')}</FieldLabel>
              <input
                id={`${idPrefix}-name`}
                name="name"
                type="text"
                autoComplete="name"
                placeholder={tx('Seu nome')}
                value={values.name}
                onChange={(event) => onValueChange('name', event.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={describedBy('name')}
                disabled={sending}
                className={formFieldClassName(fieldState('name'))}
              />
              {fieldErrors.name ? <FieldError id={errorId('name')}>{tx('Informe seu nome.')}</FieldError> : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor={`${idPrefix}-email`} className="sr-only">{tx('E-mail')}</FieldLabel>
              <input
                id={`${idPrefix}-email`}
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder={tx('Seu melhor email')}
                value={values.email}
                onChange={(event) => onValueChange('email', event.target.value.toLowerCase())}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={describedBy('email')}
                disabled={sending}
                className={formFieldClassName(fieldState('email'))}
              />
              {fieldErrors.email ? <FieldError id={errorId('email')}>{tx('Digite um e-mail válido.')}</FieldError> : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor={`${idPrefix}-country`} className="sr-only">{tx('País onde você mora')}</FieldLabel>
              <div className="flex gap-2">
                <select
                  id={`${idPrefix}-country`}
                  name="country"
                  autoComplete="country-name"
                  value={values.country}
                  onChange={(event) => onValueChange('country', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.country)}
                  aria-describedby={describedBy('country')}
                  disabled={sending}
                  className={formFieldClassName(fieldState('country'), values.country ? 'flex-1' : 'flex-1 text-ink-7 [&>option]:text-ink-3')}
                >
                  <option value="">{tx('Selecione o país')}</option>
                  {COUNTRY_CALLING_CODE_OPTIONS.map((option) => (
                    <option key={option.iso2} value={option.country}>
                      {tx(option.country)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onLocate}
                  disabled={locating || sending}
                  aria-label={tx('Usar minha localização')}
                  title={tx('Usar minha localização')}
                  className="flex size-12 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-line-soft bg-surface text-brand-strong transition hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
                >
                  <LocateFixed size={18} className={locating ? 'animate-pulse' : ''} aria-hidden="true" />
                </button>
              </div>
              {fieldErrors.country ? <FieldError id={errorId('country')}>{tx('Selecione o país.')}</FieldError> : null}
            </div>

            {captchaSlot}

            {/* Honeypot: invisível para pessoas e leitores de tela; robôs costumam preencher. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label htmlFor={`${idPrefix}-website`}>{tx('Site')}</label>
              <input
                id={`${idPrefix}-website`}
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={values.website}
                onChange={(event) => onValueChange('website', event.target.value)}
              />
            </div>

            {formError ? (
              <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium leading-normal text-red-700">
                <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <p>{formError}</p>
              </div>
            ) : null}

            <Button type="submit" variant="strong" size="xl" fullWidth disabled={sending} className="mt-1 h-[52px] text-[15px] disabled:cursor-progress">
              {sending ? (
                <>
                  <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>{tx('Enviando…')}</span>
                </>
              ) : (
                submitLabel ?? tx('Quero entrar na lista de espera')
              )}
            </Button>
          </form>
        )}
        {showSignInLink && LANDING_SIGNIN_LINK_ENABLED && status !== 'success' ? (
          <div className="flex justify-center pt-4">
            <Link href="/login" className="flex min-h-11 items-center text-sm font-semibold text-brand-strong transition hover:text-brand-strong-hover">
              {tx('Já tem conta? Entrar')}
            </Link>
          </div>
        ) : null}
      </div>

    </div>
  );
}

/**
 * Formulário de lista de espera com comportamento real (um único componente para a landing e as páginas
 * "A comunidade" e "Para empresas"). Valida no cliente, envia para /api/waitlist (que valida de novo e
 * aplica limite de tentativas e honeypot) e só mostra o sucesso depois de uma resposta OK do servidor.
 */
export function WaitlistForm({ fillHeight = false, source: fixedSource, brazil = false, brazilVisitor = false }: { fillHeight?: boolean; /** Origem fixa da landing que usa o formulário (só "community" ou "business"; o servidor valida). */ source?: 'community' | 'business'; /** Versão Brasil: país pré-selecionado e cadastro como interesse em anunciar. */ brazil?: boolean; /** Visitante do Brasil em outra página: país, máscara e captcha, sem o texto da LP. */ brazilVisitor?: boolean } = {}) {
  const { tx } = useLanguage();
  const idPrefix = useId().replace(/:/g, '');
  const source = brazil ? 'business' : fixedSource;
  const isBrazil = brazil || brazilVisitor;
  const captcha = useSimpleCaptcha(isBrazil);
  const [captchaError, setCaptchaError] = useState('');
  const initialValues: WaitlistValues = { name: '', email: '', country: isBrazil ? BRAZIL_COUNTRY_NAME : '', website: '' };
  const [values, setValues] = useState<WaitlistValues>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<WaitlistFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<WaitlistStatus>('idle');
  const [locating, setLocating] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const updateValue = (field: keyof WaitlistValues, typed: string) => {
    const value = isBrazil && field === 'name' ? maskPersonName(typed) : typed;
    const next = { ...values, [field]: value };
    setValues(next);
    // Depois da primeira tentativa, os erros acompanham a digitação: somem assim que o campo fica válido.
    if (submitted && field !== 'website') setFieldErrors(validateWaitlistFields(next));
    setFormError(null);
  };

  const detectLocation = () => {
    if (!('geolocation' in navigator)) {
      setFormError(tx('Seu navegador não suporta localização. Selecione o país manualmente.'));
      return;
    }

    setLocating(true);
    setFormError(null);

    const applyCountry = (country: string) => {
      setValues((current) => ({ ...current, country }));
      setFieldErrors((current) => {
        const { country: _removed, ...rest } = current;
        return rest;
      });
    };

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

        try {
          if (token) {
            const response = await fetch(
              `https://api.mapbox.com/geocoding/v5/mapbox.places/${longitude},${latitude}.json?access_token=${token}&types=country&limit=1`,
            );
            const data = await response.json().catch(() => null);
            const countryName = data?.features?.[0]?.text;
            if (countryName) {
              applyCountry(countryName);
              setLocating(false);
              return;
            }
          }

          // Alternativa: inferir o país a partir do fuso horário.
          const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
          const match = COUNTRY_CALLING_CODE_OPTIONS.find((option) => timeZone.toUpperCase().includes(option.iso2.toUpperCase()));
          if (match) applyCountry(match.country);
          else setFormError(tx('Não foi possível detectar o país. Selecione manualmente.'));
        } catch {
          setFormError(tx('Não foi possível detectar o país. Selecione manualmente.'));
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setFormError(tx('Permita o acesso a localização para detectar o país automaticamente.'));
      },
      { timeout: 10000 },
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'sending') return;

    setSubmitted(true);
    const errors = validateWaitlistFields(values);
    setFieldErrors(errors);
    setFormError(null);
    const missingCaptcha = isBrazil && !captcha.answer;
    setCaptchaError(missingCaptcha ? 'Resolva a soma para continuar.' : '');
    if (hasWaitlistErrors(errors) || missingCaptcha) {
      // Leva o foco ao primeiro campo com erro.
      const first = FIELD_ORDER.find((field) => errors[field]) ?? 'captcha';
      document.getElementById(`${idPrefix}-${first}`)?.focus();
      return;
    }

    const parsed = waitlistSchema.safeParse({ email: values.email, name: values.name, country: values.country, website: values.website });
    if (!parsed.success) {
      setFormError(sanitizeUserMessage(parsed.error.issues[0]?.message, 'Confira os dados e tente novamente.'));
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...parsed.data, ...(source ? { source } : {}), ...(isBrazil ? { captchaToken: captcha.token, captchaAnswer: captcha.answer } : {}) }),
      });
      const data = await response.json().catch(() => null);

      if (data?.captcha === 'retry') {
        setCaptchaError(data.error);
        void captcha.reload();
        setStatus('idle');
        return;
      }

      if (!response.ok || !data?.ok) {
        setFormError(sanitizeUserMessage(data?.error, 'Não foi possível concluir agora. Tente novamente.'));
        setStatus('idle');
        return;
      }

      setStatus('success');
    } catch {
      // Falha de rede: o que a pessoa digitou continua nos campos.
      setFormError(tx('Não conseguimos conectar agora. Confira sua internet e tente novamente.'));
      setStatus('idle');
    }
  };

  const backToStart = () => {
    setValues(initialValues);
    setFieldErrors({});
    setFormError(null);
    setSubmitted(false);
    setStatus('idle');
    setCaptchaError('');
    if (isBrazil) void captcha.reload();
  };

  return (
    <section id="lista" className={`w-full scroll-mt-24 ${fillHeight ? 'h-full' : ''}`}>
      <WaitlistFormView
        idPrefix={idPrefix}
        values={values}
        onValueChange={updateValue}
        fieldErrors={fieldErrors}
        formError={formError}
        status={status}
        locating={locating}
        onLocate={detectLocation}
        onSubmit={handleSubmit}
        onBackToStart={backToStart}
        showSignInLink
        showInvite={REFERRAL_INVITE_ENABLED}
        fillHeight={fillHeight}
        title={brazil ? tx('Você está no Brasil? Ainda não chegamos na sua região.') : undefined}
        submitLabel={brazil ? tx('Sou empresa e quero anunciar') : undefined}
        captchaSlot={isBrazil ? <CaptchaField id={`${idPrefix}-captcha`} captcha={captcha} disabled={status === 'sending'} error={captchaError ? tx(captchaError) : undefined} onChange={() => setCaptchaError('')} /> : null}
      />
    </section>
  );
}
