'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { BUSINESS_PROFILES, BUSINESS_SEGMENTS, waitlistSchema } from '@/lib/waitlist';
import { validateBusinessLead, type BusinessLeadErrors, type BusinessLeadField, type BusinessLeadValues } from '@/lib/waitlist-form';
import { BRAZIL_COUNTRY_NAME } from '@/lib/brazil-landing';
import { maskBrazilPhone, maskEmail, maskPersonName } from '@/lib/input-masks';
import { CaptchaField, useSimpleCaptcha } from './useSimpleCaptcha';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { Button, buttonClassName } from '@/components/ui/Button';
import { FieldError, FieldLabel, formFieldClassName } from '@/components/ui/FormField';

const EMPTY: BusinessLeadValues = { name: '', company: '', email: '', whatsapp: '', profile: '', segment: '', termsAccepted: false };

const TEXT_FIELDS = [
  { field: 'name', label: 'Seu nome', type: 'text', autoComplete: 'name', maxLength: 80 },
  { field: 'company', label: 'Nome da empresa ou marca', type: 'text', autoComplete: 'organization', maxLength: 120 },
  { field: 'email', label: 'E-mail', type: 'email', autoComplete: 'email', maxLength: 254 },
  { field: 'whatsapp', label: 'WhatsApp', type: 'tel', autoComplete: 'tel', maxLength: 30 },
] as const;

const MASKS: Partial<Record<BusinessLeadField, (value: string) => string>> = { name: maskPersonName, email: maskEmail, whatsapp: maskBrazilPhone };

const SELECT_FIELDS = [
  { field: 'profile', label: 'Perfil', options: BUSINESS_PROFILES },
  { field: 'segment', label: 'Segmento', options: BUSINESS_SEGMENTS },
] as const;

/**
 * Cadastro de interesse de empresas do Brasil. Grava na mesma lista de espera da landing (/api/waitlist), como
 * "Brasil" e origem "business"; os dados extras ficam na entrada do formulário.
 */
export function BusinessLeadForm() {
  const { tx } = useLanguage();
  const id = useId().replace(/:/g, '');
  const [values, setValues] = useState<BusinessLeadValues>(EMPTY);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<BusinessLeadErrors>({});
  const [failed, setFailed] = useState(false);
  const captcha = useSimpleCaptcha();
  const [captchaError, setCaptchaError] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success'>('idle');
  const [submitted, setSubmitted] = useState(false);
  const sending = status === 'sending';

  const update = <K extends BusinessLeadField>(field: K, value: BusinessLeadValues[K]) => {
    const next = { ...values, [field]: value };
    setValues(next);
    if (submitted) setErrors(validateBusinessLead(next));
    setFailed(false);
  };

  const fieldProps = (field: BusinessLeadField) => ({
    id: `${id}-${field}`,
    name: field,
    disabled: sending,
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? `${id}-${field}-error` : undefined,
  });

  const errorFor = (field: BusinessLeadField) =>
    errors[field] ? <FieldError id={`${id}-${field}-error`}>{tx(errors[field])}</FieldError> : null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;

    setSubmitted(true);
    setFailed(false);
    const nextErrors = validateBusinessLead(values);
    setErrors(nextErrors);
    const first = Object.keys(EMPTY).find((field) => nextErrors[field as BusinessLeadField]);
    const missingCaptcha = !captcha.answer;
    setCaptchaError(missingCaptcha ? 'Resolva a soma para continuar.' : '');
    if (first || missingCaptcha) {
      document.getElementById(`${id}-${first ?? 'captcha'}`)?.focus();
      return;
    }

    const parsed = waitlistSchema.safeParse({
      name: values.name,
      email: values.email,
      country: BRAZIL_COUNTRY_NAME,
      website,
      business: {
        company: values.company,
        whatsapp: values.whatsapp,
        profile: values.profile,
        segment: values.segment,
        termsAccepted: values.termsAccepted,
      },
    });
    if (!parsed.success) {
      setFailed(true);
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...parsed.data, source: 'business', captchaToken: captcha.token, captchaAnswer: captcha.answer }),
      });
      const data = await response.json().catch(() => null);
      if (data?.captcha === 'retry') {
        setCaptchaError(data.error);
        void captcha.reload();
        setStatus('idle');
        return;
      }
      if (!response.ok || !data?.ok) throw new Error('waitlist');
      setStatus('success');
    } catch {
      // O que a pessoa digitou continua nos campos.
      setFailed(true);
      setStatus('idle');
    }
  };

  return (
    <div className="@container w-full">
      <div className="mx-auto w-full max-w-[672px] rounded-[32px] bg-surface px-5 py-7 shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)] @md:px-10 @md:py-11">
        {status === 'success' ? (
          <div role="status" className="flex flex-col items-center gap-4 py-4 text-center">
            <span className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-strong">
              <Check size={32} aria-hidden="true" />
            </span>
            <h2 className="text-balance text-[26px] font-semibold leading-[1.2] tracking-normal text-ink-3 @md:text-[30px]">{tx('Seu negócio está um passo mais perto do mundo!')}</h2>
            <p className="max-w-[440px] text-balance text-base leading-[1.65] text-ink-5">
              {tx('Você está na lista de espera empresarial do Gringoou. Em breve, entraremos em contato com novidades sobre o lançamento.')}
            </p>
            <Link href="/" className={buttonClassName('strong', 'xl', 'mt-2 h-[52px] w-full text-[15px]')}>
              {tx('Voltar para o Gringoou')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-2.5" aria-busy={sending}>
            <h2 className="mb-2 text-center text-2xl font-semibold leading-[1.2] tracking-normal text-ink-3 @md:text-[30px]">{tx('Leve seu negócio para o mundo.')}</h2>

            {TEXT_FIELDS.map((item) => (
              <div key={item.field} className="flex flex-col gap-1.5">
                <FieldLabel htmlFor={`${id}-${item.field}`} className="sr-only">{tx(item.label)}</FieldLabel>
                <input
                  {...fieldProps(item.field)}
                  type={item.type}
                  autoComplete={item.autoComplete}
                  maxLength={item.maxLength}
                  required
                  placeholder={item.field === 'whatsapp' ? 'WhatsApp: (11) 91234-5678' : tx(item.label)}
                  value={values[item.field]}
                  onChange={(event) => update(item.field, MASKS[item.field]?.(event.target.value) ?? event.target.value)}
                  inputMode={item.field === 'whatsapp' ? 'tel' : undefined}
                  className={formFieldClassName(errors[item.field] ? 'error' : 'default')}
                />
                {errorFor(item.field)}
              </div>
            ))}

            {SELECT_FIELDS.map((item) => (
              <div key={item.field} className="flex flex-col gap-1.5">
                <FieldLabel htmlFor={`${id}-${item.field}`} className="sr-only">{tx(item.label)}</FieldLabel>
                <select
                  {...fieldProps(item.field)}
                  required
                  value={values[item.field]}
                  onChange={(event) => update(item.field, event.target.value)}
                  className={formFieldClassName(errors[item.field] ? 'error' : 'default', values[item.field] ? '' : 'text-ink-7 [&>option]:text-ink-3')}
                >
                  <option value="">{tx(item.label)}</option>
                  {item.options.map((option) => (
                    <option key={option} value={option}>{tx(option)}</option>
                  ))}
                </select>
                {errorFor(item.field)}
              </div>
            ))}

            <div className="flex flex-col gap-1.5">
              <label className="flex min-h-11 items-center gap-3 text-[13px] leading-normal text-ink-5">
                <input
                  {...fieldProps('termsAccepted')}
                  type="checkbox"
                  required
                  checked={values.termsAccepted}
                  onChange={(event) => update('termsAccepted', event.target.checked)}
                  className="size-5 shrink-0 accent-brand-strong"
                />
                <span>
                  {tx('Aceito os')}{' '}
                  <Link href="/terms" target="_blank" className="font-semibold text-brand-strong underline">{tx('Termos de Uso')}</Link>{' '}
                  {tx('e a')}{' '}
                  <Link href="/privacy" target="_blank" className="font-semibold text-brand-strong underline">{tx('Política de Privacidade')}</Link>.
                </span>
              </label>
              {errorFor('termsAccepted')}
            </div>

            <CaptchaField id={`${id}-captcha`} captcha={captcha} disabled={sending} error={captchaError ? tx(captchaError) : undefined} onChange={() => setCaptchaError('')} />

            {/* Honeypot: invisível para pessoas e leitores de tela; robôs costumam preencher. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <input name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
            </div>

            {failed ? (
              <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium leading-normal text-red-700">
                <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <p>{tx('Não conseguimos concluir seu cadastro. Tente novamente.')}</p>
              </div>
            ) : null}

            <Button type="submit" variant="strong" size="xl" fullWidth disabled={sending} className="mt-1 h-auto min-h-[52px] py-3 text-[15px] disabled:cursor-progress">
              {sending ? (
                <>
                  <LoaderCircle size={18} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>{tx('Estamos realizando seu cadastro...')}</span>
                </>
              ) : (
                tx('Quero levar meu negócio para o mundo')
              )}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
