'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { cn } from '@/lib/cn';

export type BreakerView = {
  key: string;
  label: string;
  effect: string;
  essential: boolean;
  paused: boolean;
  reason: string | null;
  byName: string | null;
  at: string | null;
  /** O estado não pôde ser lido agora. */
  unreadable?: boolean;
};

const formatWhen = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
};

/** Cartão de um disjuntor: selo Ativo/Pausado, motivo, quem e quando, e o interruptor (ou o cadeado, se essencial). Só props, sem rede. */
export function BreakerCard({ item, onToggle, busy = false }: { item: BreakerView; onToggle?: (item: BreakerView) => void; busy?: boolean }) {
  const { tx } = useLanguage();
  const active = !item.paused;
  const when = formatWhen(item.at);

  return (
    <li className={cn('flex flex-col gap-3 rounded-2xl border bg-surface p-4 sm:flex-row sm:items-start sm:justify-between', item.paused ? 'border-amber-300' : 'border-slate-200')}>
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">{tx(item.label)}</h3>
          {item.essential ? (
            <Badge tone="neutro" className="normal-case tracking-normal"><Lock size={11} aria-hidden="true" className="mr-1 inline" />{tx('Travado')}</Badge>
          ) : (
            <Badge tone={active ? 'success' : 'destaque'} className="normal-case tracking-normal">{active ? tx('Ativo') : tx('Pausado')}</Badge>
          )}
        </div>
        <p className="text-xs leading-relaxed text-slate-600">{tx(item.effect)}</p>
        {item.paused ? (
          <p className="text-xs font-medium text-amber-800">
            {item.reason ? `${tx('Motivo')}: ${item.reason}. ` : ''}
            {item.byName ? `${tx('Por')} ${item.byName}` : ''}
            {when ? ` · ${when}` : ''}
          </p>
        ) : null}
        {item.unreadable ? <p className="text-xs font-medium text-red-700">{tx('Não foi possível ler o estado agora.')}</p> : null}
      </div>
      {item.essential ? (
        <p className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-500"><Lock size={14} aria-hidden="true" />{tx('Sempre ativo')}</p>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={active}
          aria-label={`${tx(item.label)}: ${active ? tx('Ativo') : tx('Pausado')}`}
          disabled={busy || !onToggle}
          onClick={() => onToggle?.(item)}
          className="flex shrink-0 items-center gap-2 self-start text-xs font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className={cn('relative h-6 w-11 rounded-full transition', active ? 'bg-brand-500' : 'bg-slate-300')}>
            <span className={cn('absolute top-1 h-4 w-4 rounded-full bg-surface shadow transition', active ? 'left-6' : 'left-1')} />
          </span>
          {active ? tx('Ativo') : tx('Pausado')}
        </button>
      )}
    </li>
  );
}
