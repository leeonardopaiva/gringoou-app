'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastProvider';
import { Button, Skeleton } from '@/components/ui';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { cn } from '@/lib/cn';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';

type ModelOption = { key: string; label: string; description: string; html: string };

/** Escolha do modelo visual padrão de todos os e-mails do sistema. Vale para todo envio novo, sem mexer em código. */
export default function EmailModelPanel({ onChanged }: { onChanged: () => void }) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [models, setModels] = useState<ModelOption[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/email-model', { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar os modelos.'));
      setModels(payload.models ?? []);
      setCurrent(payload.model ?? null);
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível carregar os modelos.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const choose = async (model: ModelOption) => {
    if (saving || model.key === current) return;
    if (!window.confirm(`${tx('Definir como modelo padrão de todos os e-mails:')} ${tx(model.label)}?`)) return;
    setSaving(model.key);
    try {
      const response = await fetch('/api/admin/email-model', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.key }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível salvar o modelo.'));
      setCurrent(payload.model);
      showToast(tx('Modelo padrão atualizado.'), 'success');
      onChanged();
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível salvar o modelo.'), 'error');
    } finally {
      setSaving(null);
    }
  };

  return (
    <section aria-label={tx('Modelo padrão dos e-mails')} className="rounded-2xl border border-slate-200 bg-surface p-5">
      <h2 className="text-base font-extrabold text-ink">{tx('Modelo padrão dos e-mails')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tx('Escolha o visual usado em todos os e-mails do sistema. A troca vale para os próximos envios; quem usa a lista de espera precisa refazer o teste antes de liberar.')}</p>
      {loading ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2" role="status" aria-label={tx('Carregando modelos')}>
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {models.map((model) => {
            const active = model.key === current;
            return (
              <li key={model.key} className={cn('flex flex-col overflow-hidden rounded-2xl border bg-surface', active ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-slate-200')}>
                <iframe title={`${tx('Prévia do modelo')} ${tx(model.label)}`} sandbox="" srcDoc={model.html} className="h-64 w-full border-0 bg-white" />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-ink">{tx(model.label)}</h3>
                    {active ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700"><CircleCheck size={12} aria-hidden="true" />{tx('Em uso')}</span> : null}
                  </div>
                  <p className="text-[13px] text-slate-500">{tx(model.description)}</p>
                  <Button variant={active ? 'secondary' : 'strong'} size="lg" className="mt-auto" disabled={active || Boolean(saving)} loading={saving === model.key} onClick={() => void choose(model)}>
                    {active ? tx('Modelo atual') : tx('Definir como padrão')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
