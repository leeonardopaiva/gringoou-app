'use client';

import React from 'react';
import { BadgeCheck, CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useLanguage } from '@/components/i18n/LanguageProvider';

export type ToastCardTone = 'success' | 'error' | 'info' | 'warning';

/** Cor semântica só no círculo do ícone; o cartão em si é neutro (superfície do tema + borda fina). */
const iconCircle: Record<ToastCardTone, string> = {
  success: 'bg-emerald-50 text-emerald-700',
  error: 'bg-red-50 text-red-700',
  info: 'bg-sky-50 text-sky-700',
  warning: 'bg-amber-50 text-amber-700',
};

const icons: Record<ToastCardTone, React.ReactNode> = {
  success: <BadgeCheck size={14} aria-hidden="true" />,
  error: <CircleAlert size={14} aria-hidden="true" />,
  info: <Info size={14} aria-hidden="true" />,
  warning: <TriangleAlert size={14} aria-hidden="true" />,
};

/** Erro e aviso interrompem (role="alert"); sucesso e informação só anunciam (role="status", polite). */
export const toastRole = (tone: ToastCardTone) => (tone === 'error' || tone === 'warning' ? 'alert' : 'status');

export type ToastCardProps = {
  tone: ToastCardTone;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
  leaving?: boolean;
  /** Pausa o relógio de fechamento (mouse e foco). */
  onPause?: () => void;
  onResume?: () => void;
  className?: string;
};

/** Cartão do toast: ícone em círculo suave, título, descrição opcional, ação opcional e X discreto (alvo de 40 px). */
export function ToastCard({ tone, title, description, actionLabel, onAction, onClose, leaving = false, onPause, onResume, className }: ToastCardProps) {
  const { tx } = useLanguage();
  return (
    <div
      role={toastRole(tone)}
      aria-live={toastRole(tone) === 'status' ? 'polite' : 'assertive'}
      aria-atomic="true"
      data-tone={tone}
      tabIndex={-1}
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onFocus={onPause}
      onBlur={onResume}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose?.();
      }}
      className={cn(
        'pointer-events-auto relative flex w-full items-start gap-2.5 rounded-2xl border border-slate-200 bg-surface p-4 pr-10 text-foreground shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-300',
        leaving ? 'toast-leave' : 'toast-enter',
        className,
      )}
    >
      {/* Ícone (24 px) e primeira linha do texto (leading-6, 24 px) têm a mesma altura, então ficam alinhados. */}
      <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', iconCircle[tone])}>{icons[tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-normal leading-6">{title}</p>
        {description ? <p className="text-body-sm font-normal leading-snug text-muted-foreground">{description}</p> : null}
        {actionLabel && onAction ? (
          <button type="button" onClick={onAction} className="mt-1.5 rounded-full text-body-sm font-medium text-brand-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
            {actionLabel}
          </button>
        ) : null}
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label={tx('Fechar notificação')}
          className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-50 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
