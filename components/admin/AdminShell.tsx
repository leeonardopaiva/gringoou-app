'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useRootAdmin } from '@/hooks/useRootAdmin';
import { useUtmAccess } from '@/hooks/useUtmAccess';
import { useCapabilities } from '@/hooks/useCapabilities';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  CloudUpload,
  ImageIcon,
  LayoutGrid,
  LogOut,
  Mail,
  Newspaper,
  MapPin,
  Menu,
  MessagesSquare,
  Megaphone,
  Plug,
  WalletCards,
  Gift,
  Search,
  ShieldCheck,
  Ticket,
  Users,
  UsersRound,
  Link2,
  MailCheck,
  ToggleRight,
  Activity,
  Gauge,
  History,
  KeyRound,
  MessageSquareText,
} from 'lucide-react';
import BreakersBanner from '@/components/admin/BreakersBanner';
import GringoouLogo from '@/components/icons/GringoouLogo';
import FriendRequestBell from '@/components/feedback/FriendRequestBell';
import { Popover } from '@/components/ui/Popover';
import { CloseButton } from '@/components/ui/CloseButton';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { User } from '@/types';
import { UserRole } from '@/types';
import { useLanguage } from '@/components/i18n/LanguageProvider';

/** `permission`: item some quando o Super Administrador revoga o módulo (a API recusa de qualquer forma). */
const navigation: Array<{ href: string; label: string; icon: React.ElementType; exact?: boolean; rootOnly?: boolean; permission?: string }> = [
  { href: '/admin', label: 'Visão geral', icon: LayoutGrid, exact: true },
  { href: '/admin/ads', label: 'Anúncios pagos', icon: Megaphone, permission: 'ads.moderate' },
  { href: '/admin/moderation', label: 'Moderação', icon: ShieldCheck, permission: 'moderation.reports' },
  { href: '/admin/content', label: 'Posts e comentários', icon: MessagesSquare, permission: 'moderation.content' },
  { href: '/admin/news', label: 'Notícias', icon: Newspaper, permission: 'news.manage' },
  { href: '/admin/businesses', label: 'Negócios', icon: BriefcaseBusiness, permission: 'businesses.manage' },
  { href: '/admin/events', label: 'Eventos', icon: CalendarDays, permission: 'events.manage' },
  { href: '/admin/users', label: 'Usuários', icon: Users, permission: 'users.manage' },
  { href: '/admin/regions', label: 'Regiões', icon: MapPin, permission: 'regions.manage' },
  { href: '/admin/imports', label: 'Importação', icon: CloudUpload, permission: 'content.import' },
  { href: '/admin/banners', label: 'Banners', icon: ImageIcon, permission: 'banners.manage' },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics.read' },
  { href: '/admin/invites', label: 'Convites', icon: Ticket, permission: 'invites.manage' },
  { href: '/admin/marketing', label: 'Marketing', icon: Mail },
  { href: '/admin/utm', label: 'UTM', icon: Link2 },
  // Central de Operações (exclusiva do Super Administrador).
  { href: '/admin/operations', label: 'Central de Operações', icon: Gauge, rootOnly: true },
  { href: '/admin/integrations', label: 'Integrações', icon: Plug, rootOnly: true },
  { href: '/admin/features', label: 'Funcionalidades', icon: ToggleRight, rootOnly: true },
  { href: '/admin/permissions', label: 'Perfis e permissões', icon: KeyRound, rootOnly: true },
  { href: '/admin/monitoring', label: 'Monitoramento', icon: Activity, rootOnly: true },
  { href: '/admin/feedback', label: 'Feedbacks', icon: MessageSquareText, rootOnly: true },
  { href: '/admin/emails', label: 'E-mails do sistema', icon: MailCheck, rootOnly: true },
  { href: '/admin/audit', label: 'Auditoria', icon: History, rootOnly: true },
  { href: '/admin/plans', label: 'Planos de anúncios', icon: WalletCards, rootOnly: true },
  { href: '/admin/coupons', label: 'Cupons de cortesia', icon: Gift, rootOnly: true },
];

export default function AdminShell({ user, children }: { user: User; children: React.ReactNode }) {
  const { tx } = useLanguage();
  const pathname = usePathname() || '/admin';
  const router = useRouter();
  const searchParams = useSearchParams();
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isRoot = useRootAdmin() === true;
  const canManageUtm = useUtmAccess();
  const capabilities = useCapabilities();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(searchParams?.get('q') ?? '');
  // Entradas de formulários ainda NOVAS: aparecem como contador no item "Convites" (só administradores).
  const [newSubmissions, setNewSubmissions] = useState(0);
  const segment = pathname.split('/')[2] || '';

  useEffect(() => {
    setSearchQuery(searchParams?.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    if (user.role !== UserRole.ADMIN) return;
    let active = true;
    const refresh = () => {
      void fetch('/api/admin/form-submissions/summary', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => { if (active && typeof payload?.newCount === 'number') setNewSubmissions(payload.newCount); })
        .catch(() => undefined);
    };
    refresh();
    window.addEventListener('form-submissions-changed', refresh);
    return () => { active = false; window.removeEventListener('form-submissions-changed', refresh); };
    // Recarrega ao trocar de seção do painel, o que cobre tratar uma entrada e voltar ao menu.
  }, [user.role, pathname]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchQuery.trim();
    const searchableSections = new Set(['businesses', 'events', 'users', 'suggestions']);
    const destination = searchableSections.has(segment) ? pathname : '/admin/users';
    router.push(query ? `${destination}?q=${encodeURIComponent(query)}` : destination);
  };

  const profileHref = user.username ? `/perfil/${user.username}` : '/profile';

  const sidebar = (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-[74px] items-center border-b border-slate-200 px-6"><GringoouLogo size={25} /></div>
      <div className="flex-1 overflow-y-auto px-3 py-5">
        <p className="px-3 pb-3 text-[10px] font-extrabold uppercase tracking-wide text-slate-400">{tx('Principal')}</p>
        <nav className="space-y-1" aria-label={tx('Navegação administrativa')}>
          {navigation.filter((item) => (!item.rootOnly || isRoot) && (item.href === '/admin/utm' ? canManageUtm : user.role === UserRole.ADMIN || (user.role === UserRole.MODERATOR && (item.href === '/admin/moderation' || item.href === '/admin/news' || item.href === '/admin/content')))).filter((item) => !item.permission || !capabilities || capabilities.has(item.permission)).map((item) => {
            const Icon = item.icon;
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={cn('flex h-11 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition', item.rootOnly
                ? (active ? 'bg-[#F6EBC8] text-[#7A5C0F]' : 'text-[#8A6A12] hover:bg-[#FBF3DB] hover:text-[#6B4F0B]')
                : (active ? 'bg-wash-5 text-[#2B5DF5]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'))}>
                <Icon size={18} strokeWidth={2} />
                <span className="flex-1">{tx(item.label)}</span>
                {item.href === '/admin/invites' && newSubmissions > 0 ? (
                  <span aria-label={`${newSubmissions} ${tx('novas entradas de formulários')}`} className="min-w-5 rounded-full bg-brand-500 px-1.5 text-center text-[11px] font-bold leading-5 text-white">{newSubmissions > 99 ? '99+' : newSubmissions}</span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-wash-1 text-ink">
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-72 border-r border-slate-200 lg:block">{sidebar}</aside>
      {mobileOpen ? <div className="fixed inset-0 z-[80] lg:hidden"><button type="button" aria-label={tx('Fechar menu')} className="absolute inset-0 bg-scrim/35" onClick={() => setMobileOpen(false)} /><aside className="relative h-full w-72 shadow-xl">{sidebar}<CloseButton className="absolute right-3 top-4" onClick={() => setMobileOpen(false)} /></aside></div> : null}
      <div className="lg:pl-72">
        <header className="sticky top-0 z-40 flex h-[74px] items-center justify-between border-b border-slate-200 bg-surface px-4 sm:px-7">
          <div className="flex items-center gap-3"><button type="button" className="rounded-xl p-2 text-slate-600 lg:hidden" onClick={() => setMobileOpen(true)}><Menu size={22} /></button><span className="text-sm font-extrabold">{user.role === UserRole.MODERATOR ? tx('Moderação') : tx('Administração')}</span></div>
          <div className="flex items-center gap-2">
            <form onSubmit={submitSearch} role="search" className="hidden w-56 sm:block"><div className="flex h-10 items-center gap-2 rounded-full border border-slate-200 bg-wash-1 px-4 focus-within:border-[#2B5DF5]/40 focus-within:ring-2 focus-within:ring-[#2B5DF5]/10"><Search size={16} className="text-slate-400" /><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} aria-label={tx('Buscar no painel')} placeholder={tx('Buscar...')} className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400" /></div></form>
            <div className="[&_button:first-child]:h-10 [&_button:first-child]:w-10 [&_button:first-child]:rounded-full [&_button:first-child]:border [&_button:first-child]:border-slate-200 [&_button:first-child]:p-0 [&_button:first-child]:text-slate-400">
              <FriendRequestBell adminMode />
            </div>
            <div ref={accountMenuRef} className="relative">
              <button type="button" aria-label={tx('Abrir menu do perfil')} aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((value) => !value)} className="flex h-10 items-center gap-2 rounded-full border border-slate-200 px-2.5 transition hover:bg-slate-50"><Avatar src={user.avatar} name={user.name} size="xs" /><span className="hidden max-w-28 truncate text-xs font-bold sm:block">{user.name}</span><ChevronDown size={14} className="text-slate-400" /></button>
              <Popover open={accountMenuOpen} onClose={() => setAccountMenuOpen(false)} anchorRef={accountMenuRef} align="end" role="dialog" unstyled className="w-64 overflow-hidden rounded-2xl border border-slate-200 bg-surface p-2 shadow-xl shadow-slate-950/10">
                <div>
                  <Link href={profileHref} onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-3 rounded-xl p-3 hover:bg-slate-50"><Avatar src={user.avatar} name={user.name} size="sm" /><span className="min-w-0"><strong className="block truncate text-sm text-slate-900">{user.name}</strong><span className="block truncate text-xs text-slate-500">{user.email || tx('Administrador')}</span></span></Link>
                  <div className="my-1 border-t border-slate-100" />
                  <Link href="/home" onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"><UsersRound size={16} />{tx('Voltar à comunidade')}</Link>
                  <button type="button" onClick={() => void signOut({ callbackUrl: '/login?switchAccount=1' })} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"><LogOut size={16} />{tx('Sair')}</button>
                </div>
              </Popover>
            </div>
          </div>
        </header>
        <BreakersBanner />
        <main className="min-h-[calc(100dvh-74px)]">{children}</main>
      </div>
    </div>
  );
}
