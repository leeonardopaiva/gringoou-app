'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { formFieldClassName } from '@/components/ui/FormField';
import { Skeleton } from '@/components/ui/Skeleton';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { sanitizeUserMessage } from '@/lib/user-error';
import { cn } from '@/lib/cn';

/** Peças comuns das telas da Central de Operações. */

export async function opsRequest<T>(url: string, init?: { method: 'POST' | 'PATCH'; body: unknown }): Promise<T> {
  const response = await fetch(url, init ? { method: init.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body) } : { cache: 'no-store' });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error ?? payload?.message, 'Não foi possível concluir agora.'));
  return payload as T;
}

export function useOpsData<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await opsRequest<T>(url));
      setError(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Não foi possível carregar.');
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload };
}

export function OpsPage({ title, description, actions, children }: { title: string; description: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const { tx } = useLanguage();
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-extrabold uppercase tracking-wide text-slate-400">{tx('Central de Operações')}</p>
          <h1 className="text-h2 font-bold text-foreground">{tx(title)}</h1>
          <p className="max-w-2xl text-sm text-slate-600">{tx(description)}</p>
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

export function OpsState({ loading, error, onRetry, children }: { loading: boolean; error: string | null; onRetry: () => void; children: React.ReactNode }) {
  const { tx } = useLanguage();
  if (error) {
    return (
      <Alert tone="erro" title={tx('Não foi possível carregar.')} description={error}>
        <Button size="sm" variant="secondary" onClick={onRetry}>{tx('Tentar de novo')}</Button>
      </Alert>
    );
  }
  if (loading) return <div className="space-y-3" role="status" aria-label={tx('Carregando...')}><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></div>;
  return <>{children}</>;
}

export function Panel({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  const { tx } = useLanguage();
  return (
    <section className={cn('rounded-2xl border border-slate-200 bg-surface p-4', className)}>
      {title ? <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wide text-slate-500">{tx(title)}</h2> : null}
      {children}
    </section>
  );
}

export function Select({ label, value, onChange, options, className }: { label: string; value: string; onChange: (value: string) => void; options: Array<[string, string]>; className?: string }) {
  const { tx } = useLanguage();
  return (
    <label className={cn('flex min-w-36 flex-col gap-1 text-xs font-bold text-slate-500', className)}>
      {tx(label)}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={formFieldClassName('default', 'h-10 px-3 text-sm font-medium')}>
        {options.map(([key, text]) => <option key={key} value={key}>{tx(text)}</option>)}
      </select>
    </label>
  );
}

export const formatWhen = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '-');
