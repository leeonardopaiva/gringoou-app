'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { FieldError, FieldLabel, formFieldClassName } from '@/components/ui/FormField';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { contactSchema } from '@/lib/contact';
import { sanitizeUserMessage } from '@/lib/user-error';

type Values = { name: string; email: string; message: string; website: string; captchaAnswer: string };
type Errors = Partial<Record<'name' | 'email' | 'message' | 'captchaAnswer', string>>;

const EMPTY: Values = { name: '', email: '', message: '', website: '', captchaAnswer: '' };

/** Modal "Fale conosco": nome, e-mail e mensagem (só placeholders), enviados para /api/contact. */
export function ContactModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx } = useLanguage();
  const id = useId().replace(/:/g, '');
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'success'>('idle');
  const [captcha, setCaptcha] = useState<{ question: string; token: string } | null>(null);

  const loadCaptcha = useCallback(async () => {
    try {
      const response = await fetch('/api/contact', { cache: 'no-store' });
      setCaptcha(response.ok ? await response.json() : null);
    } catch {
      setCaptcha(null);
    }
  }, []);

  useEffect(() => {
    if (open) void loadCaptcha();
  }, [open, loadCaptcha]);

  const set = (field: keyof Values, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  const close = () => {
    onClose();
    if (status === 'success') {
      setValues(EMPTY);
      setStatus('idle');
    }
    setErrors({});
    setFormError(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === 'sending') return;
    if (!captcha) { setFormError(tx('Não foi possível carregar a verificação. Tente novamente.')); void loadCaptcha(); return; }
    const parsed = contactSchema.safeParse({ ...values, captchaToken: captcha.token });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof Errors;
        if (field && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setStatus('sending');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        setFormError(sanitizeUserMessage(data?.error, 'Não foi possível enviar agora. Tente novamente.'));
        if (data?.captcha === 'retry') { setValues((current) => ({ ...current, captchaAnswer: '' })); void loadCaptcha(); }
        setStatus('idle');
        return;
      }
      setStatus('success');
    } catch {
      setFormError(tx('Não conseguimos conectar agora. Confira sua internet e tente novamente.'));
      setStatus('idle');
    }
  };

  const sending = status === 'sending';

  return (
    // theme-light: a landing é sempre clara, e o modal abre fora da página (portal).
    <Modal open={open} onClose={close} title={tx('Fale conosco')} className="theme-light">
      {status === 'success' ? (
        <div role="status" className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="flex size-[72px] items-center justify-center rounded-full bg-brand-100 text-brand-strong">
            <Check size={32} aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-ink-3">{tx('Recebemos sua mensagem.')}</p>
          <Button variant="strong" size="lg" fullWidth onClick={close}>{tx('Fechar')}</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3.5" aria-busy={sending}>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={`${id}-name`} className="sr-only">{tx('Nome')}</FieldLabel>
            <input id={`${id}-name`} type="text" autoComplete="name" placeholder={tx('Seu nome')} value={values.name} disabled={sending}
              onChange={(event) => set('name', event.target.value)} aria-invalid={Boolean(errors.name)}
              className={formFieldClassName(errors.name ? 'error' : 'default')} />
            {errors.name ? <FieldError>{tx('Informe seu nome.')}</FieldError> : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={`${id}-email`} className="sr-only">{tx('E-mail')}</FieldLabel>
            <input id={`${id}-email`} type="email" autoComplete="email" placeholder={tx('Seu melhor email')} value={values.email} disabled={sending}
              onChange={(event) => set('email', event.target.value)} aria-invalid={Boolean(errors.email)}
              className={formFieldClassName(errors.email ? 'error' : 'default')} />
            {errors.email ? <FieldError>{tx('Digite um e-mail válido.')}</FieldError> : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={`${id}-message`} className="sr-only">{tx('Mensagem')}</FieldLabel>
            <textarea id={`${id}-message`} rows={5} maxLength={2000} placeholder={tx('Escreva sua mensagem')} value={values.message} disabled={sending}
              onChange={(event) => set('message', event.target.value)} aria-invalid={Boolean(errors.message)}
              className={`${formFieldClassName(errors.message ? 'error' : 'default')} h-auto resize-none py-3`} />
            {errors.message ? <FieldError>{tx('Escreva sua mensagem.')}</FieldError> : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={`${id}-captcha`} className="sr-only">{tx('Verificação')}</FieldLabel>
            <div className="flex items-center gap-3">
              <span className="flex h-12 min-w-[96px] shrink-0 select-none items-center justify-center rounded-2xl bg-wash-1 px-4 text-base font-semibold text-ink-3" aria-live="polite">{captcha ? `${captcha.question} =` : '…'}</span>
              <input id={`${id}-captcha`} type="text" inputMode="numeric" autoComplete="off" maxLength={3} placeholder={tx('Resultado')} value={values.captchaAnswer} disabled={sending}
                onChange={(event) => set('captchaAnswer', event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.captchaAnswer)}
                className={formFieldClassName(errors.captchaAnswer ? 'error' : 'default')} />
            </div>
            {errors.captchaAnswer ? <FieldError>{tx('Resolva a soma para continuar.')}</FieldError> : null}
          </div>
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor={`${id}-website`}>{tx('Site')}</label>
            <input id={`${id}-website`} type="text" tabIndex={-1} autoComplete="off" value={values.website}
              onChange={(event) => set('website', event.target.value)} />
          </div>
          {formError ? (
            <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium leading-normal text-red-700">
              <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>{formError}</p>
            </div>
          ) : null}
          <Button type="submit" variant="strong" size="xl" fullWidth disabled={sending} className="h-[52px] text-[15px]">
            {sending ? (
              <>
                <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>{tx('Enviando…')}</span>
              </>
            ) : tx('Enviar mensagem')}
          </Button>
        </form>
      )}
    </Modal>
  );
}
