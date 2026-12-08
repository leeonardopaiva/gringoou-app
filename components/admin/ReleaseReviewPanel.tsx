'use client';

import { useState } from 'react';
import { CircleAlert, CircleCheck, Info, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FieldLabel, formFieldClassName } from '@/components/ui/FormField';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { cn } from '@/lib/cn';

export type ReleaseTestResult = { kind: 'success' | 'error' | 'nosend'; message: string } | null;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Etapa de revisão da liberação de acesso: o que será enviado (assunto, quantidade, destinatários mascarados),
 * a prévia do e-mail em <iframe sandbox> (sem scripts nem acesso à página) e o envio de um teste.
 * Só apresenta; as chamadas de rede ficam em ReleaseAccessModal. Também é usado no styleguide.
 */
export function ReleaseReviewPanel({
  subject,
  html,
  text,
  count,
  recipients,
  recipientsLabel,
  testEmail,
  onTestEmailChange,
  myEmail,
  onSendTest,
  testing,
  result,
  disabled = false,
}: {
  subject: string;
  html: string;
  text: string;
  count: number;
  /** E-mails já mascarados (ex.: a***@gmail.com). */
  recipients?: string[];
  /** Quando é um reenvio, descreve a pessoa (já mascarada). */
  recipientsLabel?: string;
  testEmail: string;
  onTestEmailChange: (value: string) => void;
  myEmail?: string;
  onSendTest: () => void;
  testing: boolean;
  result: ReleaseTestResult;
  disabled?: boolean;
}) {
  const { tx } = useLanguage();
  const [tab, setTab] = useState<'html' | 'text'>('html');
  const testValid = EMAIL_PATTERN.test(testEmail.trim());
  const extra = recipients && count > recipients.length ? count - recipients.length : 0;

  return (
    <div className="space-y-4">
      <dl className="grid gap-3 rounded-2xl bg-wash-1 p-4 text-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Assunto')}</dt>
          <dd className="mt-0.5 font-semibold text-ink">{subject}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Quem recebe')}</dt>
          <dd className="mt-0.5 text-slate-700">{tx('Pessoas da lista de espera, cada uma com o seu convite pessoal.')}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Destinatários neste envio')}</dt>
          <dd className="mt-0.5 text-lg font-extrabold text-ink">{count}</dd>
        </div>
        {recipientsLabel ? (
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Pessoa')}</dt>
            <dd className="mt-0.5 break-all text-slate-700">{recipientsLabel}</dd>
          </div>
        ) : null}
        {recipients && recipients.length > 0 ? (
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Primeiros destinatários (e-mails parcialmente ocultos)')}</dt>
            <dd className="mt-1">
              <ul className="flex flex-wrap gap-1.5">
                {recipients.map((email, index) => (
                  <li key={`${email}-${index}`} className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">{email}</li>
                ))}
                {extra > 0 ? <li className="px-1 py-1 text-xs font-semibold text-slate-500">+ {extra} {tx('pessoas')}</li> : null}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>

      <section aria-label={tx('Prévia do e-mail')}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-ink">{tx('Prévia')}</h3>
          <div role="tablist" aria-label={tx('Formato da prévia')} className="inline-flex rounded-full bg-slate-100 p-1">
            {(['html', 'text'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={tab === mode}
                onClick={() => setTab(mode)}
                className={cn('min-h-9 rounded-full px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', tab === mode ? 'bg-surface text-ink shadow-sm' : 'text-slate-500')}
              >
                {mode === 'html' ? tx('Como a pessoa vê') : tx('Somente texto')}
              </button>
            ))}
          </div>
        </div>
        {tab === 'html' ? (
          <iframe title={tx('Prévia do e-mail')} sandbox="" srcDoc={html} className="h-[340px] w-full rounded-xl border border-slate-200 bg-white sm:h-[420px]" />
        ) : (
          <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 sm:max-h-[420px]">{text}</pre>
        )}
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-500"><Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{tx('Nome, link e validade são de exemplo; cada pessoa recebe os seus.')}</p>
      </section>

      <section aria-label={tx('Enviar um teste')} className="rounded-2xl border border-slate-200 p-4">
        <h3 className="text-sm font-extrabold text-ink">{tx('Enviar um teste')}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{tx('O botão de enviar só libera depois de um teste enviado de verdade.')}</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <FieldLabel htmlFor="release-test-email">{tx('E-mail de teste')}</FieldLabel>
            <input
              id="release-test-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              value={testEmail}
              disabled={disabled || testing}
              onChange={(event) => onTestEmailChange(event.target.value)}
              aria-invalid={testEmail.length > 0 && !testValid}
              placeholder="voce@exemplo.com"
              className={formFieldClassName(testEmail.length > 0 && !testValid ? 'error' : 'default')}
            />
          </div>
          <Button variant="strong" size="lg" iconLeft={<Send size={16} aria-hidden="true" />} onClick={onSendTest} loading={testing} disabled={disabled || !testValid}>
            {tx('Enviar teste')}
          </Button>
        </div>
        {myEmail && testEmail.trim().toLowerCase() !== myEmail.toLowerCase() ? (
          <button type="button" disabled={disabled || testing} onClick={() => onTestEmailChange(myEmail)} className="mt-2 min-h-11 text-sm font-semibold text-brand-strong underline disabled:opacity-50">
            {tx('Usar o meu e-mail')}
          </button>
        ) : null}
        {testEmail.length > 0 && !testValid ? (
          <p role="alert" className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-red-700"><CircleAlert size={16} aria-hidden="true" />{tx('Digite um e-mail válido.')}</p>
        ) : null}
        {result ? (
          <p
            role={result.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium',
              result.kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : result.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900',
            )}
          >
            {result.kind === 'success' ? <CircleCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
            <span>{result.message}</span>
          </p>
        ) : null}
      </section>
    </div>
  );
}
