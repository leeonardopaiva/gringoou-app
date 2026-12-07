'use client';

import React from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Peças de campo de formulário "grande" (landing e telas públicas): rótulo visível acima, campo de 48 px
 * com cantos de 16 px e mensagem de erro abaixo. Diferente do `Input` (pílula de 44 px usada dentro do app).
 */

/** Classes do campo (input/select). `state="focus"` força o visual de foco (usado no styleguide). */
export const formFieldClassName = (state: 'default' | 'focus' | 'error' = 'default', className?: string) =>
  cn(
    'box-border h-12 w-full min-w-0 rounded-2xl border-[1.5px] bg-surface px-4 text-base text-ink-3 outline-none transition-[border-color,box-shadow] placeholder:text-ink-7 @md:text-[15px]',
    state === 'error' && 'border-red-700 focus:border-brand-strong focus:ring-4 focus:ring-brand-100',
    state === 'focus' && 'border-brand-strong ring-4 ring-brand-100',
    state === 'default' && 'border-line-soft focus:border-brand-strong focus:ring-4 focus:ring-brand-100',
    className,
  );

export const FieldLabel: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({ className, ...rest }) => (
  <label className={cn('text-[13px] font-semibold text-ink-3', className)} {...rest} />
);

/** Mensagem de erro de campo: ícone + texto em vermelho, anunciada por leitores de tela. */
export const FieldError: React.FC<{ id?: string; children: React.ReactNode; className?: string }> = ({ id, children, className }) => (
  <p id={id} role="alert" className={cn('flex items-center gap-1.5 text-[13px] font-medium leading-normal text-red-700', className)}>
    <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
    {children}
  </p>
);
