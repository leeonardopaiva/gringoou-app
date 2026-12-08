import { Briefcase, Building2, CalendarDays, House, MessageCircle, Newspaper, ShoppingBag, Users, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '@/lib/i18n/dictionaries';

export type SectionShortcut = { href: string; labelKey: TranslationKey; icon: LucideIcon };

/**
 * Botões principais da Home (categorias), na ordem em que aparecem. Fonte única de ícones e rotas: a Home e
 * os atalhos do Gringo AI leem esta lista.
 */
export const HOME_SHORTCUTS: SectionShortcut[] = [
  { href: '/businesses', labelKey: 'menu.businesses', icon: Building2 },
  { href: '/community', labelKey: 'menu.community', icon: Users },
  { href: '/events', labelKey: 'menu.events', icon: CalendarDays },
  { href: '/jobs', labelKey: 'menu.jobs', icon: Briefcase },
  { href: '/marketplace', labelKey: 'menu.marketplace', icon: ShoppingBag },
  { href: '/housing', labelKey: 'menu.housing', icon: House },
];

/** Demais seções, reveladas pelo chip "+" do Gringo AI. */
export const MORE_SHORTCUTS: SectionShortcut[] = [
  { href: '/news', labelKey: 'menu.news', icon: Newspaper },
  { href: '/groups', labelKey: 'menu.groups', icon: MessageCircle },
];
