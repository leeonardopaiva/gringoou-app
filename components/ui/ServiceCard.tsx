'use client';

import React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ServiceCardProps = {
  href: string;
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onDisabledClick?: () => void;
  onActivate?: () => void;
};

export const ServiceCard: React.FC<ServiceCardProps> = ({
  href,
  icon: Icon,
  label,
  disabled = false,
  onDisabledClick,
  onActivate,
}) => {
  // Botão de categoria: sem círculo atrás do ícone, ícone e texto na cor de marca, borda suave (token line-tile).
  const classes = cn(
    'flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-line-tile bg-surface p-3 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
    disabled ? 'cursor-pointer opacity-50' : 'hover:border-brand-300 active:scale-95',
  );

  const content = (
    <>
      <Icon size={26} strokeWidth={2} aria-hidden="true" className={disabled ? 'text-slate-400' : 'text-brand-700'} />
      <span
        className={cn(
          'block text-center text-caption font-medium leading-tight',
          disabled ? 'text-slate-400' : 'text-foreground',
        )}
      >
        {label}
      </span>
    </>
  );

  if (disabled) {
    return (
      <button type="button" aria-disabled="true" onClick={onDisabledClick} className={classes}>
        {content}
      </button>
    );
  }

  if (onActivate) {
    return (
      <button type="button" onClick={onActivate} className={classes}>
        {content}
      </button>
    );
  }

  return (
    <Link href={href} className={classes}>
      {content}
    </Link>
  );
};