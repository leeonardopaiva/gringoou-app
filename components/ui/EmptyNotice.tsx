import React from 'react';
import { BriefcaseBusiness, CalendarDays, Inbox, MessageCircleHeart, MessagesSquare, Newspaper, Search, Users } from 'lucide-react';
import { cn } from '@/lib/cn';

const ICONS = {
  generic: Inbox,
  posts: Newspaper,
  business: BriefcaseBusiness,
  groups: Users,
  events: CalendarDays,
  search: Search,
  messages: MessagesSquare,
  comments: MessageCircleHeart,
} as const;

export type EmptyNoticeIcon = keyof typeof ICONS;

/**
 * Aviso amigável para listas sem conteúdo: ícone suave, título curto e uma frase de apoio (sem caixa tracejada).
 * `plain` tira o círculo cinza atrás do ícone e usa o azul de marca (estado vazio de comentários).
 */
export const EmptyNotice: React.FC<{ title: string; description?: string; icon?: EmptyNoticeIcon; plain?: boolean; /** Botão ou link que leva a uma ação que já existe (ex.: criar o primeiro item). */ action?: React.ReactNode; className?: string }> = ({ title, description, icon = 'generic', action, plain = false, className }) => {
  const Icon = ICONS[icon];
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      <span className={cn('flex items-center justify-center', plain ? 'text-brand-500' : 'h-12 w-12 rounded-full bg-slate-100 text-slate-400')} aria-hidden>
        <Icon size={plain ? 34 : 22} strokeWidth={plain ? 1.75 : 2} />
      </span>
      <p className={cn('text-sm', plain ? 'font-medium text-slate-500' : 'font-semibold text-slate-700')}>{title}</p>
      {description ? <p className="max-w-xs text-xs leading-5 text-slate-500">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
};

export default EmptyNotice;
