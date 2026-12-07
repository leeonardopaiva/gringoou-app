'use client';

import { useId, useState } from 'react';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { Button } from '@/components/ui/Button';
import { FieldError, FieldLabel, formFieldClassName } from '@/components/ui/FormField';

/**
 * Convite a um amigo. `onInvite` é o ponto único de integração com o futuro endpoint (ainda não existe):
 * enquanto não for passado, o botão fica desativado. "Agora não" sempre dispensa o convite.
 */
export function ReferralInviteForm({
  onInvite,
  onDismiss,
  className,
}: {
  onInvite?: (email: string) => Promise<void>;
  onDismiss: () => void;
  className?: string;
}) {
  const { tx } = useLanguage();
  const id = useId().replace(/:/g, '');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onInvite || status === 'sending') return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(tx('Digite um e-mail válido.'));
      return;
    }
    setError(null);
    setFormError(null);
    setStatus('sending');
    try {
      await onInvite(email.trim());
      setStatus('sent');
    } catch {
      setFormError(tx('Não foi possível enviar agora. Tente novamente.'));
      setStatus('idle');
    }
  };

  if (status === 'sent') {
    return (
      <div role="status" className={`flex flex-col items-center gap-3 text-center ${className ?? ''}`}>
        <span className="flex size-10 items-center justify-center rounded-full bg-brand-100 text-brand-strong"><Check size={20} aria-hidden="true" /></span>
        <p className="text-sm font-semibold text-ink-3">{tx('Convite enviado!')}</p>
        <button type="button" onClick={onDismiss} className="min-h-11 px-4 text-sm font-semibold text-ink-5 hover:text-ink-3">{tx('Fechar')}</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={`flex w-full flex-col gap-3 ${className ?? ''}`} aria-busy={status === 'sending'}>
      <p className="text-center text-base font-semibold text-ink-3">{tx('Convide um amigo para a Gringoou')}</p>
      <FieldLabel htmlFor={`${id}-email`} className="sr-only">{tx('E-mail do seu amigo')}</FieldLabel>
      <input id={`${id}-email`} type="email" autoComplete="off" placeholder={tx('E-mail do seu amigo')} value={email}
        disabled={status === 'sending'} aria-invalid={Boolean(error)}
        onChange={(event) => { setEmail(event.target.value); setError(null); }}
        className={formFieldClassName(error ? 'error' : 'default')} />
      {error ? <FieldError>{error}</FieldError> : null}
      {formError ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700">
          <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><p>{formError}</p>
        </div>
      ) : null}
      <Button type="submit" variant="strong" size="xl" fullWidth disabled={!onInvite || status === 'sending'} className="h-[52px] text-[15px]">
        {status === 'sending' ? <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : tx('Convidar amigo')}
      </Button>
      <button type="button" onClick={onDismiss} className="min-h-11 text-sm font-semibold text-ink-5 hover:text-ink-3">{tx('Agora não')}</button>
    </form>
  );
}
