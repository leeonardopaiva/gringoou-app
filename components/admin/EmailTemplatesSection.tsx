'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, CircleCheck, RefreshCcw, Send, Zap } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastProvider';
import { Button, Skeleton } from '@/components/ui';
import { FieldLabel, formFieldClassName } from '@/components/ui/FormField';
import { InfoTip } from '@/components/ui/InfoTip';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import EmailModelPanel from '@/components/admin/EmailModelPanel';
import { cn } from '@/lib/cn';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';

type TemplateItem = {
  id: string;
  group: string;
  name: string;
  trigger: string;
  audience: string;
  automatic: boolean;
  source: string;
  subject: string;
  text: string;
  html: string;
};

type Delivery = { mode: 'smtp' | 'console' | 'unavailable'; sender: string; senderValid: boolean };

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

/** Admin > E-mails: confere o que o sistema envia (inclusive os automáticos) e manda um teste para um endereço seu. */
export default function EmailTemplatesSection({ defaultEmail }: { defaultEmail?: string | null }) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [groups, setGroups] = useState<Record<string, string>>({});
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<'html' | 'text'>('html');
  const [to, setTo] = useState(defaultEmail ?? '');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/email-templates', { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar os e-mails.'));
      setTemplates(payload.templates ?? []);
      setGroups(payload.groups ?? {});
      setDelivery(payload.delivery ?? null);
      setSelectedId((current) => current ?? payload.templates?.[0]?.id ?? null);
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível carregar os e-mails.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = templates.find((item) => item.id === selectedId) ?? null;
  const grouped = useMemo(() => {
    const map = new Map<string, TemplateItem[]>();
    for (const item of templates) map.set(item.group, [...(map.get(item.group) ?? []), item]);
    return [...map.entries()];
  }, [templates]);

  const toValid = EMAIL_PATTERN.test(to.trim());
  const canSend = Boolean(selected) && toValid && !sending && delivery?.mode !== 'unavailable';

  const sendTest = async () => {
    if (!selected || !canSend) return;
    setSending(true);
    setSentTo(null);
    try {
      const response = await fetch('/api/admin/email-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selected.id, to: to.trim() }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível enviar o teste.'));
      setSentTo(payload.mode === 'console' ? `${to.trim()} (${tx('só no log do servidor: SMTP não configurado')})` : to.trim());
      showToast(tx('Teste enviado.'), 'success');
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível enviar o teste.'), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-7 sm:px-7 lg:px-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-1.5 text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">
            {tx('E-mails do sistema')}
            <InfoTip text={tx('Veja exatamente o que as pessoas recebem, inclusive os e-mails automáticos, e envie um teste para o seu endereço antes de liberar. O modelo visual padrão é escolhido abaixo; os textos ficam no código.')} />
          </h1>
          <p className="mt-1 text-sm text-slate-500">{tx('Os links e códigos dos testes são de exemplo e não funcionam.')}</p>
        </div>
        <button type="button" aria-label={tx('Atualizar')} title={tx('Atualizar')} onClick={() => void load()} disabled={loading} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface text-slate-500 transition hover:bg-slate-50 disabled:opacity-50">
          <RefreshCcw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
        </button>
      </div>

      <EmailModelPanel onChanged={() => void load()} />

      {delivery ? <DeliveryBanner delivery={delivery} /> : null}

      {loading && templates.length === 0 ? (
        <div className="space-y-3" role="status" aria-label={tx('Carregando e-mails')}>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <nav aria-label={tx('Lista de e-mails')} className="space-y-5">
            {grouped.map(([group, list]) => (
              <section key={group} aria-label={tx(groups[group] ?? group)}>
                <h2 className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx(groups[group] ?? group)}</h2>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-surface">
                  {list.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => { setSelectedId(item.id); setSentTo(null); }}
                        aria-current={item.id === selectedId ? 'true' : undefined}
                        className={cn('flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500', item.id === selectedId ? 'bg-brand-100 text-ink' : 'text-slate-700 hover:bg-slate-50')}
                      >
                        <span className="min-w-0 flex-1 text-sm font-bold leading-snug">{tx(item.name)}</span>
                        {item.automatic ? <span title={tx('Disparado automaticamente')} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600"><Zap size={11} aria-hidden="true" />{tx('Auto')}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>

          {selected ? (
            <section aria-label={tx(selected.name)} className="min-w-0 space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-surface p-5">
                <h2 className="text-lg font-extrabold text-ink">{tx(selected.name)}</h2>
                <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Quando é enviado')}</dt>
                    <dd className="mt-0.5 text-slate-700">{tx(selected.trigger)}{selected.automatic ? ` ${tx('É automático: sai sozinho, sem revisão antes do envio.')}` : ''}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Quem recebe')}</dt>
                    <dd className="mt-0.5 text-slate-700">{tx(selected.audience)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Onde está no código')}</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-700">{selected.source}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Assunto')}</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{selected.subject}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-surface p-5">
                <h3 className="text-sm font-extrabold text-ink">{tx('Enviar um teste')}</h3>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <FieldLabel htmlFor="email-test-to">{tx('E-mail que vai receber o teste')}</FieldLabel>
                    <input
                      id="email-test-to"
                      type="email"
                      inputMode="email"
                      autoComplete="off"
                      value={to}
                      onChange={(event) => setTo(event.target.value)}
                      aria-invalid={to.length > 0 && !toValid}
                      placeholder="voce@exemplo.com"
                      className={formFieldClassName(to.length > 0 && !toValid ? 'error' : 'default')}
                    />
                  </div>
                  <Button variant="strong" size="lg" iconLeft={<Send size={16} aria-hidden="true" />} onClick={() => void sendTest()} loading={sending} disabled={!canSend}>
                    {tx('Enviar teste')}
                  </Button>
                </div>
                {defaultEmail && to.trim().toLowerCase() !== defaultEmail.toLowerCase() ? (
                  <button type="button" onClick={() => setTo(defaultEmail)} className="mt-2 min-h-11 text-sm font-semibold text-brand-strong underline">{tx('Usar o meu e-mail')} ({defaultEmail})</button>
                ) : null}
                {to.length > 0 && !toValid ? <p role="alert" className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-red-700"><CircleAlert size={16} aria-hidden="true" />{tx('Digite um e-mail válido.')}</p> : null}
                {sentTo ? <p role="status" className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-emerald-700"><CircleCheck size={16} aria-hidden="true" />{tx('Teste enviado para')} {sentTo}. {tx('O assunto começa com [TESTE].')}</p> : null}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-surface p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-extrabold text-ink">{tx('Prévia')}</h3>
                  <div role="tablist" aria-label={tx('Formato da prévia')} className="inline-flex rounded-full bg-slate-100 p-1">
                    {(['html', 'text'] as const).map((mode) => (
                      <button key={mode} type="button" role="tab" aria-selected={view === mode} onClick={() => setView(mode)} className={cn('min-h-9 rounded-full px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', view === mode ? 'bg-surface text-ink shadow-sm' : 'text-slate-500')}>
                        {mode === 'html' ? tx('Como a pessoa vê') : tx('Somente texto')}
                      </button>
                    ))}
                  </div>
                </div>
                {view === 'html' ? (
                  <iframe title={`${tx('Prévia do e-mail')}: ${selected.name}`} sandbox="" srcDoc={selected.html} className="h-[620px] w-full rounded-xl border border-slate-200 bg-white" />
                ) : (
                  <pre className="max-h-[620px] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">{selected.text}</pre>
                )}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

function DeliveryBanner({ delivery }: { delivery: Delivery }) {
  const { tx } = useLanguage();
  const ok = delivery.mode === 'smtp' && delivery.senderValid;
  const message =
    delivery.mode === 'unavailable'
      ? tx('Envio indisponível: o SMTP não está configurado neste ambiente, então não é possível enviar testes.')
      : delivery.mode === 'console'
        ? tx('Modo de desenvolvimento: os e-mails não saem de verdade, só aparecem no log do servidor.')
        : delivery.senderValid
          ? `${tx('Envio real ativo. Remetente:')} ${delivery.sender}`
          : `${tx('Atenção: o remetente configurado não é válido para produção:')} ${delivery.sender}`;
  return (
    <p role="status" className={cn('flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm font-medium', ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900')}>
      {ok ? <CircleCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <span>{message}</span>
    </p>
  );
}
