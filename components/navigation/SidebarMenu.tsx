'use client';

import React from 'react';
import { cn } from '@/lib/cn';

export const SidebarMenu: React.FC<{ children: React.ReactNode; className?: string; label?: string }> = ({ children, className, label = 'Menu principal' }) => (
  <nav aria-label={label} className={cn('space-y-1', className)}>{children}</nav>
);

/** Dica de texto para ícones da sidebar colapsada: aparece no hover e no foco do teclado (o `title` nativo não aparece no foco). */
export const SidebarTooltip: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <span className={cn('group/tip relative flex', className)}>
    {children}
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 z-[200] ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-caption font-semibold text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
    >
      {label}
    </span>
  </span>
);

export type SidebarMenuItemProps = {
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  badge?: string;
  /** `success` mostra o selo em verde vivo, logo depois do nome (ex.: ADS). */
  badgeTone?: 'default' | 'success';
  onClick?: () => void;
  collapsed?: boolean;
  /** `dark` é usado no painel do negócio (menu escuro, destaque no azul da marca). */
  tone?: 'light' | 'dark';
};

export const SidebarMenuItem: React.FC<SidebarMenuItemProps> = ({ label, icon, active = false, disabled = false, badge, badgeTone = 'default', onClick, collapsed = false, tone = 'light' }) => {
  const button = (
  <button
    type="button"
    disabled={disabled}
    aria-current={active ? 'page' : undefined}
    aria-label={collapsed ? label : undefined}
    onClick={onClick}
    className={cn(
      'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors',
      collapsed && 'justify-center px-2',
      tone === 'dark'
        ? active ? 'bg-[#0065bf] text-white' : 'text-white/70 hover:bg-[#339eff]/20 hover:text-white'
        : active ? 'bg-brand-100 text-brand-600' : 'text-foreground hover:bg-brand-100',
      disabled && 'cursor-not-allowed opacity-45',
    )}
  >
    <span className={tone === 'dark' ? (active ? 'text-white' : 'text-white/55') : active ? 'text-brand-500' : 'text-muted-foreground'}>{icon}</span>
    {!collapsed ? <span className="text-body-sm font-semibold">{label}</span> : null}
    {badge && !collapsed ? (
      badgeTone === 'success'
        ? <span className="rounded-md bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold uppercase leading-none tracking-wide text-white">{badge}</span>
        : <span className="ml-auto rounded-full bg-bg px-2 py-1 text-caption font-semibold text-muted-foreground">{badge}</span>
    ) : null}
  </button>
  );
  return collapsed ? <SidebarTooltip label={label} className="w-full">{button}</SidebarTooltip> : button;
};
