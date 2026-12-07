'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyNotice } from '@/components/ui/EmptyNotice';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MapPin, Plus, Search, UsersRound } from 'lucide-react';
import PageHeader from '@/components/navigation/PageHeader';
import { ContentColumn } from '@/components/ui/ContentColumn';
import { buttonClassName } from '@/components/ui/Button';
import CreateGroupModal from '@/components/groups/CreateGroupModal';
import { useIntersectionTrigger } from '@/hooks/useIntersectionTrigger';
import { loadRegionGroups } from '@/lib/content-api';
import type { RegionalGroupCard } from '@/lib/content-contracts';
import type { User } from '@/types';
import { useLanguage } from '@/components/i18n/LanguageProvider';

const getInitials = (name: string) =>
  name
    .split(' ')
    .map((part) => part.trim()[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

const formatCompactMemberCount = (count: number) => {
  if (count < 1000) return `${count}`;
  const compactValue = count / 1000;
  const formattedValue = Number.isInteger(compactValue) ? compactValue.toFixed(0) : compactValue.toFixed(1);
  return `${formattedValue.replace('.', ',')}k`;
};

const countries = [
  ['US', 'Estados Unidos'],
  ['BR', 'Brasil'],
  ['PT', 'Portugal'],
  ['CA', 'Canada'],
  ['GB', 'Reino Unido'],
  ['IE', 'Irlanda'],
] as const;

const groupMatchesSearch = (group: RegionalGroupCard, query: string) => {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;
  return [group.name, group.category, group.regionLabel]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(normalizedQuery));
};

const GroupAvatar = ({ group }: { group: RegionalGroupCard }) => (
  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-100 text-lg font-bold text-brand-700">
    {group.imageUrl || group.coverImageUrl ? (
      <img src={group.imageUrl || group.coverImageUrl || ''} alt="" className="h-full w-full object-cover" />
    ) : (
      getInitials(group.name)
    )}
  </div>
);

const GroupRow = ({ group }: { group: RegionalGroupCard }) => {
  const { tx } = useLanguage();
  return (
  <Link
    href={group.publicPath}
    className="group flex min-h-[76px] items-center gap-3 rounded-2xl px-1 py-2 transition hover:bg-slate-50"
  >
    <GroupAvatar group={group} />
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-extrabold text-slate-900 group-hover:text-brand-700">{group.name}</p>
      <p className="mt-1 text-sm text-slate-600">{formatCompactMemberCount(group.memberCount)} {tx('membros')}</p>
      {group.category ? <p className="mt-0.5 truncate text-xs text-slate-400">{group.category}</p> : null}
    </div>
    <span className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-slate-300 px-5 text-sm font-bold text-slate-700 transition group-hover:border-brand-strong group-hover:text-brand-strong">
      {tx('Entrar')}
    </span>
  </Link>
);
};

const GroupsDirectory: React.FC<{ user: User }> = ({ user }) => {
  const { tx } = useLanguage();
  const router = useRouter();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [groups, setGroups] = useState<RegionalGroupCard[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [nextOffset, setNextOffset] = useState(0);
  const [country, setCountry] = useState('US');
  const [query, setQuery] = useState('');
  const [myGroups, setMyGroups] = useState<RegionalGroupCard[]>([]);

  const filteredGroups = useMemo(() => groups.filter((group) => groupMatchesSearch(group, query)), [groups, query]);

  const loadGroupsPage = useCallback(
    async ({ offset, replace }: { offset: number; replace: boolean }) => {
      if (!user.regionKey && !country) {
        setGroups([]);
        setLoadingInitial(false);
        setLoadingMore(false);
        setHasMore(false);
        setNextOffset(0);
        return;
      }

      if (replace) setLoadingInitial(true);
      else setLoadingMore(true);

      try {
        const payload = await loadRegionGroups({
          regionKey: country === 'US' ? user.regionKey : undefined,
          country,
          limit: 12,
          offset,
        });

        setGroups((current) => (replace ? payload.groups : [...current, ...payload.groups]));
        setHasMore(payload.hasMore);
        setNextOffset(payload.nextOffset);
      } catch (error) {
        console.error('Failed to load groups:', error);
        if (replace) {
          setGroups([]);
          setHasMore(false);
          setNextOffset(0);
        }
      } finally {
        setLoadingInitial(false);
        setLoadingMore(false);
      }
    },
    [country, user.regionKey],
  );

  const reloadGroups = useCallback(async () => {
    setGroups([]);
    setHasMore(true);
    setNextOffset(0);
    await loadGroupsPage({ offset: 0, replace: true });
  }, [loadGroupsPage]);

  const loadMoreGroups = useCallback(async () => {
    if (!hasMore || loadingInitial || loadingMore) return;
    await loadGroupsPage({ offset: nextOffset, replace: false });
  }, [hasMore, loadGroupsPage, loadingInitial, loadingMore, nextOffset]);

  const sentinelRef = useIntersectionTrigger(
    () => {
      if (!hasMore || loadingInitial || loadingMore) return;
      void loadMoreGroups();
    },
    { enabled: Boolean(user.regionKey || country) && hasMore },
  );

  useEffect(() => {
    void reloadGroups();
  }, [country, reloadGroups, user.regionKey]);

  const reloadMyGroups = useCallback(async () => {
    try {
      const response = await fetch('/api/groups?mine=1&limit=8');
      const payload = response.ok ? await response.json() : null;
      setMyGroups(Array.isArray(payload?.groups) ? payload.groups : []);
    } catch {
      // silencioso: a lista "Seus grupos" e apenas complementar
    }
  }, []);

  useEffect(() => {
    void reloadMyGroups();
  }, [reloadMyGroups]);

  const handleGroupCreated = useCallback(
    (group: { publicPath?: string } | null) => {
      if (group?.publicPath) {
        router.push(group.publicPath);
        return;
      }
      void reloadGroups();
      void reloadMyGroups();
    },
    [reloadGroups, reloadMyGroups, router],
  );

  return (
    <ContentColumn size="compact" className="animate-in pb-20 fade-in slide-in-from-bottom-4 duration-500">
      <PageHeader
        title={tx('Grupos')}
        filters={{
            fields: [
              { type: 'search', id: 'q', label: tx('Buscar'), placeholder: tx('Buscar em todos os grupos') },
              { type: 'select', id: 'country', label: tx('País'), options: countries.map(([value, label]) => ({ value, label })) },
            ],
            values: { q: query, country },
            defaults: { country: 'US' },
            onApply: (values) => {
              setQuery(String(values.q ?? ''));
              setCountry(String(values.country ?? 'US'));
            },
            onClear: () => {
              setQuery('');
              setCountry('US');
            },
          }}
        action={
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            aria-label={tx('Criar grupo')}
            className={buttonClassName('neutral', 'md', 'h-11 w-11 px-0')}
          >
            <Plus size={22} />
          </button>
        }
      />

      <div className="mt-4 space-y-6">

        {myGroups.length ? (
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <UsersRound size={16} className="text-brand-500" />
              <h2 className="text-sm font-extrabold text-slate-900">{tx('Seus grupos')}</h2>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {myGroups.map((group) => (
                <Link key={group.id} href={group.publicPath} className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center">
                  <GroupAvatar group={group} />
                  <p className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-700">{group.name}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-950">{tx('Grupos perto de você')}</h2>
            <span className="text-xs font-bold text-slate-400">{filteredGroups.length}</span>
          </div>

          {loadingInitial ? (
            <div className="space-y-3">
              {Array.from({ length: 7 }).map((_, index) => (
                <div key={index} className="flex animate-pulse items-center gap-3 rounded-2xl py-2">
                  <div className="h-14 w-14 rounded-full bg-slate-100" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/3 rounded-full bg-slate-100" />
                    <div className="h-3 w-1/3 rounded-full bg-slate-100" />
                  </div>
                  <div className="h-10 w-20 rounded-full bg-slate-100" />
                </div>
              ))}
            </div>
          ) : filteredGroups.length === 0 ? (
            <EmptyNotice
              icon="groups"
              title={tx('Nenhum grupo encontrado')}
              description={tx('Tente outro filtro ou crie um grupo para a sua região.')}
              action={<button type="button" onClick={() => setCreateModalOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-brand-strong px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-strong-hover"><Plus size={16} aria-hidden="true" /> {tx('Criar o primeiro grupo')}</button>}
            />
          ) : (
            <div className="space-y-1">
              {filteredGroups.map((group) => <GroupRow key={group.id} group={group} />)}
              {loadingMore ? <div className="h-16 animate-pulse rounded-2xl bg-slate-100" /> : null}
              {hasMore ? <div ref={sentinelRef} className="h-1" aria-hidden="true" /> : null}
            </div>
          )}
        </section>
      </div>

      <CreateGroupModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={handleGroupCreated}
      />
    </ContentColumn>
  );
};

export default GroupsDirectory;
