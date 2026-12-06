'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock3, MessageCircle, Megaphone, RefreshCcw, Store, Users } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { InfoTip } from '@/components/ui/InfoTip';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import WaitlistGrowthCard, { type WaitlistSummary } from '@/components/admin/WaitlistGrowthCard';
import { availablePeriods, defaultPeriod, type PeriodDays, type PeriodStatsData } from '@/lib/dashboard-periods';

type Section = 'ads' | 'moderation' | 'businesses' | 'events' | 'users' | 'regions' | 'imports' | 'banners' | 'analytics';
type Actor = { name: string | null; email: string | null };
type Dashboard = {
  stats: { totalUsers: number; publishedBusinesses: number; publishedEvents: number; publishedPosts: number; pendingBusinesses: number; pendingEvents: number; pendingPosts: number; newSuggestions: number; activeRegions: number; totalReferrals: number; convertedReferrals: number };
  waitlist: WaitlistSummary;
  periods: PeriodStatsData;
  pendingBusinesses: Array<{ id: string; name: string; createdAt: string; createdBy: Actor }>;
  pendingEvents: Array<{ id: string; title: string; createdAt: string; createdBy: Actor }>;
  pendingPosts: Array<{ id: string; content: string; createdAt: string; author: Actor }>;
  suggestions: Array<{ id: string; message: string; createdAt: string; user: { name: string | null; username: string | null } }>;
  banners: Array<{ id: string; name: string; paymentStatus: string; campaignStatus: string }>;
  regions: Array<{ key: string; label: string; isActive: boolean }>;
};

const compactNumber = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const relativeDate = (value: string) => {
  const hours = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 3_600_000));
  return hours < 24 ? `ha ${hours}h` : `ha ${Math.floor(hours / 24)}d`;
};

export default function AdminOverview({ dashboard, loading, refreshing, onRefresh, onNavigate }: { dashboard: Dashboard | null; loading: boolean; refreshing: boolean; onRefresh: () => void; onNavigate: (section: Section) => void }) {
  const { tx } = useLanguage();
  // Só aparecem períodos que cabem na idade dos dados (um filtro de 30 dias só existe depois de 30 dias de uso).
  const periods = useMemo(() => availablePeriods(dashboard?.periods.firstActivityAt), [dashboard?.periods.firstActivityAt]);
  const [chosen, setChosen] = useState<PeriodDays | 'all' | null>(null);
  const period: PeriodDays | null = chosen === 'all' ? null : chosen && periods.includes(chosen) ? chosen : defaultPeriod(periods);
  const periodLabel = period ? `${period} ${tx('dias')}` : tx('todo o período');
  const inPeriod = (counts: PeriodStatsData['users'] | undefined, total: number) => (period && counts ? counts[period] : total);
  const pendingAds = dashboard?.banners.filter((banner) => banner.paymentStatus === 'PAID' && banner.campaignStatus !== 'ACTIVE') ?? [];
  const totalPending = (dashboard?.stats.pendingBusinesses ?? 0) + (dashboard?.stats.pendingEvents ?? 0) + (dashboard?.stats.pendingPosts ?? 0) + pendingAds.length;
  const kpis = [
    { label: tx('Pendências'), value: totalPending, caption: tx('Agora · requer atenção'), icon: Clock3, color: 'bg-amber-100 text-amber-600', section: 'moderation' as const },
    { label: tx('Anúncios'), value: pendingAds.length, caption: tx('Agora · aguardando revisão'), icon: Megaphone, color: 'bg-blue-50 text-[#2B5DF5]', section: 'ads' as const },
    { label: tx('Usuários'), value: inPeriod(dashboard?.periods.users, dashboard?.stats.totalUsers ?? 0), caption: `${period ? `${tx('novos em')} ${periodLabel}` : tx('desde o início')} · ${dashboard?.stats.totalUsers ?? 0} ${tx('no total')}`, icon: Users, color: 'bg-emerald-50 text-emerald-600', section: 'users' as const },
    { label: tx('Negócios'), value: inPeriod(dashboard?.periods.businesses, dashboard?.stats.publishedBusinesses ?? 0), caption: `${period ? `${tx('novos em')} ${periodLabel}` : tx('desde o início')} · ${dashboard?.stats.publishedBusinesses ?? 0} ${tx('publicados')}`, icon: Store, color: 'bg-violet-50 text-violet-600', section: 'businesses' as const },
    { label: tx('Eventos'), value: inPeriod(dashboard?.periods.events, dashboard?.stats.publishedEvents ?? 0), caption: `${period ? `${tx('novos em')} ${periodLabel}` : tx('desde o início')} · ${dashboard?.stats.publishedEvents ?? 0} ${tx('publicados')}`, icon: CalendarDays, color: 'bg-amber-50 text-amber-600', section: 'events' as const },
    { label: tx('Sugestoes'), value: inPeriod(dashboard?.periods.suggestions, dashboard?.stats.newSuggestions ?? 0), caption: `${period ? `${tx('recebidas em')} ${periodLabel}` : tx('desde o início')} · ${dashboard?.stats.newSuggestions ?? 0} ${tx('novas')}`, icon: MessageCircle, color: 'bg-slate-50 text-slate-500', section: 'moderation' as const },
  ];
  const pendingItems = [
    ...pendingAds.slice(0, 2).map((item) => ({ id: item.id, type: 'Anúncio', title: item.name, author: 'Gringoou Ads', date: '', color: 'bg-blue-50 text-blue-600', section: 'ads' as const })),
    ...(dashboard?.pendingPosts.slice(0, 2).map((item) => ({ id: item.id, type: 'Post', title: item.content, author: item.author.name || item.author.email || 'Usuário', date: relativeDate(item.createdAt), color: 'bg-red-50 text-red-600', section: 'moderation' as const })) ?? []),
    ...(dashboard?.pendingBusinesses.slice(0, 2).map((item) => ({ id: item.id, type: 'Negócio', title: item.name, author: item.createdBy.name || item.createdBy.email || 'Usuário', date: relativeDate(item.createdAt), color: 'bg-violet-50 text-violet-600', section: 'businesses' as const })) ?? []),
    ...(dashboard?.pendingEvents.slice(0, 1).map((item) => ({ id: item.id, type: 'Evento', title: item.title, author: item.createdBy.name || item.createdBy.email || 'Usuário', date: relativeDate(item.createdAt), color: 'bg-amber-50 text-amber-600', section: 'events' as const })) ?? []),
  ].slice(0, 5);

  return (
    <div className="mx-auto max-w-[1500px] space-y-7 px-4 py-7 sm:px-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="flex items-center gap-1.5 text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">{tx('Visão geral')}<InfoTip text={tx('Pendências, moderação e atalhos para os recursos da plataforma.')} /></h1>
        <div className="flex flex-wrap items-center gap-3">{periods.length ? <div role="group" aria-label={tx('Período')} className="inline-flex rounded-full border border-slate-200 bg-surface p-1">{periods.map((days) => <button key={days} type="button" aria-pressed={period === days} onClick={() => setChosen(days)} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${period === days ? 'bg-[#2B5DF5] text-white' : 'text-slate-500 hover:bg-slate-50'}`}>{days} {tx('dias')}</button>)}<button type="button" aria-pressed={period === null} onClick={() => setChosen('all')} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${period === null ? 'bg-[#2B5DF5] text-white' : 'text-slate-500 hover:bg-slate-50'}`}>{tx('Todo o período')}</button></div> : null}<button type="button" aria-label={tx('Atualizar')} title={tx('Atualizar')} disabled={refreshing} onClick={onRefresh} className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-surface text-slate-500 transition hover:bg-slate-50 disabled:opacity-50"><RefreshCcw size={16} className={refreshing ? 'animate-spin' : ''} /></button></div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        {loading && !dashboard ? Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-24 animate-pulse rounded-2xl bg-surface sm:h-44" />) : kpis.map((item) => { const Icon = item.icon; return <button key={item.label} type="button" onClick={() => onNavigate(item.section)} className="group rounded-2xl border border-slate-200 bg-surface p-3.5 text-left sm:p-5 shadow-[0_2px_12px_rgba(15,23,42,0.035)] transition hover:-translate-y-0.5 hover:border-blue-200"><div className="flex items-start justify-between"><span className={`flex h-8 w-8 items-center justify-center rounded-full sm:h-10 sm:w-10 ${item.color}`}><Icon size={17} /></span><span className="text-[11px] font-bold text-[#2B5DF5] opacity-0 transition group-hover:opacity-100">{tx('Ver →')}</span></div><p className="mt-2.5 text-2xl font-extrabold leading-none text-ink sm:mt-5 sm:text-3xl">{compactNumber.format(item.value)}</p><p className="mt-1 text-xs font-bold text-ink">{tx(item.label)}</p><p className="mt-0.5 truncate text-[11px] text-slate-400">{item.caption}</p></button>; })}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <WaitlistGrowthCard waitlist={dashboard?.waitlist ?? null} loading={loading} periodDays={period} periodCount={period ? dashboard?.periods.waitlist[period] : undefined} />

        <div className="space-y-5">
          <Card padded={false} className="rounded-2xl border border-slate-200 shadow-none">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5"><div className="flex items-center gap-2"><h2 className="text-sm font-extrabold">{tx('Pendências')}</h2><span className="rounded-full bg-[#FDF156]/45 px-2 py-0.5 text-[10px] font-bold text-amber-700">{totalPending}</span></div><button type="button" onClick={() => onNavigate('moderation')} className="text-xs font-bold text-[#2B5DF5]">{tx('Ver todas')}</button></div>
            <div className="divide-y divide-slate-100 px-5">
              {pendingItems.map((item) => <div key={`${item.type}-${item.id}`} className="flex items-center gap-3 py-2.5"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${item.color}`}>{tx(item.type)}</span><p className="truncate text-sm font-bold text-ink">{item.title}</p></div><p className="mt-0.5 truncate text-[11px] text-slate-400">{tx('por')} {item.author}{item.date ? ` · ${item.date}` : ''}</p></div><Button variant="secondary" size="xs" onClick={() => onNavigate(item.section)}>{tx('Revisar')}</Button></div>)}
              {!pendingItems.length && !loading ? <div className="py-6 text-center"><CheckCircle2 className="mx-auto text-emerald-500" size={20} /><p className="mt-2 text-sm font-bold">{tx('Tudo em dia')}</p><p className="mt-0.5 text-xs text-slate-400">{tx('Não existem itens aguardando revisão.')}</p></div> : null}
            </div>
          </Card>

          <Card className="rounded-2xl border border-slate-200 shadow-none"><h2 className="text-sm font-extrabold">{tx('Ações rapidas')}</h2><div className="mt-3 grid grid-cols-2 gap-2.5">{[['Usuários','users'],['Banners','banners'],['Importar','imports'],['Denuncias','moderation']].map(([label, section]) => <button key={label} type="button" onClick={() => onNavigate(section as Section)} className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold transition hover:border-blue-300 hover:bg-blue-50">{tx(label)}</button>)}</div></Card>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="rounded-2xl border border-slate-200 shadow-none"><h2 className="text-sm font-extrabold">{tx('Resumo atual')}</h2><div className="mt-3 divide-y divide-slate-100">{[['Usuários cadastrados', dashboard?.stats.totalUsers ?? 0, dashboard?.periods.users], ['Posts publicados', dashboard?.stats.publishedPosts ?? 0, dashboard?.periods.posts], ['Negócios publicados', dashboard?.stats.publishedBusinesses ?? 0, dashboard?.periods.businesses], ['Eventos publicados', dashboard?.stats.publishedEvents ?? 0, dashboard?.periods.events]].map(([label, value, counts]) => <div key={String(label)} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-slate-500">{tx(String(label))}</span><span className="flex items-center gap-2">{period && counts ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">+{compactNumber.format((counts as PeriodStatsData['users'])[period])} {tx('em')} {period}d</span> : null}<strong>{compactNumber.format(Number(value))}</strong></span></div>)}</div></Card>
        <Card className="rounded-2xl border border-slate-200 shadow-none"><h2 className="text-sm font-extrabold">{tx('Regiões ativas')}</h2><div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{dashboard?.regions.filter((region) => region.isActive).slice(0, 6).map((region) => <div key={region.key}><div className="flex justify-between text-xs"><strong>{tx(region.label)}</strong><span className="text-emerald-600">{tx('Ativa')}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-slate-100"><div className="h-full w-full rounded-full bg-[#2B5DF5]" /></div></div>)}</div></Card>
      </div>
    </div>
  );
}
