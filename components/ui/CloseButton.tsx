'use client';

import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useLanguage } from '@/components/i18n/LanguageProvider';

export interface CloseButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** "light": modais e painéis (fundo claro/escuro do tema). "dark": sobre imagem ou fundo escuro (lightbox). "raised": branco com sombra, sobre fundo suave (assistente). */
  tone?: 'light' | 'dark' | 'raised';
}

/**
 * Botão de fechar único do app: redondo, com "X", 40×40 px de área de toque e foco visível.
 * Posicione com `className` (ex.: "absolute right-4 top-4"). O nome acessível é sempre "Fechar".
 */
export const CloseButton = React.forwardRef<HTMLButtonElement, CloseButtonProps>(({ tone = 'light', className, ...rest }, ref) => {
  const { tx } = useLanguage();
  return (
    <button
      ref={ref}
      type="button"
      aria-label={tx('Fechar')}
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60',
        tone === 'dark'
          ? 'bg-white/10 text-white hover:bg-white/20 focus-visible:ring-white'
          : tone === 'raised'
            ? 'bg-surface text-text shadow-[0_2px_12px_rgba(15,43,99,0.10)] hover:shadow-[0_4px_16px_rgba(15,43,99,0.16)] focus-visible:ring-brand-300'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-text focus-visible:ring-brand-300',
        className,
      )}
      {...rest}
    >
      <X size={20} aria-hidden="true" />
    </button>
  );
});
CloseButton.displayName = 'CloseButton';
