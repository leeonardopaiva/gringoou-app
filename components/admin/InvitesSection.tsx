'use client';

import { InfoTip } from '@/components/ui/InfoTip';
import React, { startTransition, useEffect, useState } from 'react';
import { Copy, Download, Link2, Mail, Plus, Search, Ticket, Users } from 'lucide-react';
import { FormSubmissionsSection } from './FormSubmissionsSection';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Tabs } from '../ui/Tabs';
import { ReleaseAccessModal } from './ReleaseAccessModal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { Pagination } from '../ui/Pagination';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { useToast } from '../feedback/ToastProvider';
import { sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type InviteStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
type WaitlistStatus = 'PENDING' | 'INVITED' | 'ACTIVE';

type InviteRow = {
  id: string;
  number: number | null;
  status: InviteStatus;
  email: string | null;
  usageLimit: number;
  usedCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdBy: { id: string; name: string | null; email: string | null } | null;
  waitlistEntry: { id: string; email: string; name: string | null; status: WaitlistStatus } | null;
  _count: { usages: number };
};

type WaitlistRow = {
  id: string;
  number: number | null;
  email: string;
  name: string | null;
  country: string | null;
  status: WaitlistStatus;
  invitedAt: string | null;
  createdAt: string;
  invites: Array<{ id: string; status: InviteStatus; createdAt: string }>;
  /** Landings de origem do cadastro (vazio = origem não registrada). */
  sources: string[];
};

type InviteDetail = {
  id: string;
  status: InviteStatus;
  email: string | null;
  usageLimit: number;
  usedCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdBy: { id: string; name: string | null; email: string | null } | null;
  revokedBy: { id: string; name: string | null; email: string | null } | null;
  waitlistEntry: { id: string; email: string; name: string | null; status: WaitlistStatus } | null;
  usages: Array<{ id: string; createdAt: string; user: { id: string; name: string | null; email: string | null; username: string | null } }>;
};

const STATUS_TONE: Record<InviteStatus, 'success' | 'primary' | 'neutro' | 'erro'> = {
  ACTIVE: 'success',
  USED: 'neutro',
  EXPIRED: 'erro',
  REVOKED: 'erro',
};

const STATUS_LABEL: Record<InviteStatus, string> = {
  ACTIVE: 'Ativo',
  USED: 'Utilizado',
  EXPIRED: 'Expirado',
  REVOKED: 'Revogado',
};

const WAITLIST_LABEL: Record<WaitlistStatus, string> = {
  PENDING: 'Aguardando',
  INVITED: 'Convidado',
  ACTIVE: 'Cadastrado',
};

const TAB_DESCRIPTION: Record<InvitesTab, string> = {
  invites: 'Códigos de acesso gerados para liberar novos cadastros.',
  waitlist: 'Pessoas interessadas, com a origem de cada cadastro.',
  forms: 'Tudo que os visitantes enviam pelos formulários do site.',
};

const formatDate = (iso: string | null) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
};

const PAGE_SIZE = 20;

// Número de referência com zeros à esquerda (ex.: 000042), o mesmo que vai no CSV.
const formatNumber = (value: number | null) => (value === null ? '—' : String(value).padStart(6, '0'));

const NO_COUNTRY = '__none__';
const NO_SOURCE = '__none__';

const SOURCE_LABEL: Record<string, string> = { community: 'Comunidade', business: 'Empresas' };

type SourceCounts = { all: number; community: number; business: number; none: number };
type InvitesTab = 'invites' | 'waitlist' | 'forms';

type CountryOption = { country: string | null; count: number };

const InvitesSection: React.FC = () => {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [tab, setTab] = useState<InvitesTab>('invites');

  // Invites state
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [invitesTotal, setInvitesTotal] = useState(0);
  const [invitesPage, setInvitesPage] = useState(1);
  const [invitesSearch, setInvitesSearch] = useState('');
  const [invitesStatus, setInvitesStatus] = useState('');
  const [invitesLoading, setInvitesLoading] = useState(true);

  // Waitlist state
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([]);
  const [waitlistTotal, setWaitlistTotal] = useState(0);
  const [waitlistPage, setWaitlistPage] = useState(1);
  const [waitlistSearch, setWaitlistSearch] = useState('');
  const [waitlistStatus, setWaitlistStatus] = useState('');
  const [waitlistCountry, setWaitlistCountry] = useState('');
  const [waitlistCountries, setWaitlistCountries] = useState<CountryOption[]>([]);
  const [waitlistSource, setWaitlistSource] = useState('');
  const [waitlistScope, setWaitlistScope] = useState('');
  const [sourceCounts, setSourceCounts] = useState<SourceCounts>({ all: 0, community: 0, business: 0, none: 0 });
  const [waitlistOverallTotal, setWaitlistOverallTotal] = useState(0);
  const [waitlistLoading, setWaitlistLoading] = useState(false);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ email: '', usageLimit: '1', expiresAt: '', waitlistEntryId: '' });
  const [creating, setCreating] = useState(false);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  // Liberação de acesso em lote
  const [showRelease, setShowRelease] = useState(false);
  // Reenvio por linha: abre a mesma revisão (prévia + teste) da liberação, para uma pessoa só.
  const [resendTarget, setResendTarget] = useState<{ id: string; email: string } | null>(null);

  // Detail modal
  const [detail, setDetail] = useState<InviteDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadInvites = async (page = invitesPage) => {
    setInvitesLoading(true);
    try {
      const params = new URLSearchParams();
      if (invitesSearch) params.set('q', invitesSearch);
      if (invitesStatus) params.set('status', invitesStatus);
      params.set('page', String(page));
      const response = await fetch(`/api/admin/invites?${params.toString()}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Erro ao carregar convites.'));
      startTransition(() => {
        setInvites(payload.invites ?? []);
        setInvitesTotal(payload.total ?? 0);
      });
    } catch (error) {
      console.error('Failed to load invites:', error);
      setInvites([]);
    } finally {
      setInvitesLoading(false);
    }
  };

  const loadWaitlist = async (page = waitlistPage) => {
    setWaitlistLoading(true);
    try {
      const params = new URLSearchParams();
      if (waitlistSearch) params.set('q', waitlistSearch);
      if (waitlistStatus) params.set('status', waitlistStatus);
      if (waitlistCountry) params.set('country', waitlistCountry);
      if (waitlistSource) params.set('source', waitlistSource);
      if (waitlistScope) params.set('scope', waitlistScope);
      params.set('page', String(page));
      const response = await fetch(`/api/admin/waitlist?${params.toString()}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Erro ao carregar lista de espera.'));
      startTransition(() => {
        setWaitlist(payload.entries ?? []);
        setWaitlistTotal(payload.total ?? 0);
        setWaitlistCountries(payload.countries ?? []);
        setWaitlistOverallTotal(payload.overallTotal ?? 0);
        if (payload.sourceCounts) setSourceCounts(payload.sourceCounts);
      });
    } catch (error) {
      console.error('Failed to load waitlist:', error);
      setWaitlist([]);
    } finally {
      setWaitlistLoading(false);
    }
  };

  useEffect(() => {
    void loadInvites();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invitesPage, invitesSearch, invitesStatus]);

  useEffect(() => {
    if (tab === 'waitlist') void loadWaitlist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, waitlistPage, waitlistSearch, waitlistStatus, waitlistCountry, waitlistSource, waitlistScope]);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setCreatedCode(null);
    try {
      const response = await fetch('/api/admin/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: createForm.email,
          usageLimit: Number(createForm.usageLimit) || 1,
          expiresAt: createForm.expiresAt ? new Date(createForm.expiresAt).toISOString() : null,
          waitlistEntryId: createForm.waitlistEntryId || null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, 'Não foi possível gerar o convite.'), 'error');
        return;
      }
      setCreatedCode(payload.invite.code);
      setCreateForm({ email: '', usageLimit: '1', expiresAt: '', waitlistEntryId: '' });
      void loadInvites(1);
    } catch (error) {
      console.error('Failed to create invite:', error);
      showToast(tx('Não foi possível gerar o convite.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      const response = await fetch(`/api/admin/invites/${id}`, { method: 'POST' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, 'Não foi possível revogar.'), 'error');
        return;
      }
      showToast(tx('Convite revogado.'), 'success');
      void loadInvites(invitesPage);
    } catch {
      showToast(tx('Não foi possível revogar.'), 'error');
    }
  };

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      const response = await fetch(`/api/admin/invites/${id}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Erro ao carregar detalhes.'));
      setDetail(payload.invite);
    } catch (error) {
      console.error('Failed to load invite detail:', error);
      showToast(tx('Não foi possível carregar os detalhes.'), 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copiado.`, 'success');
    } catch {
      showToast(tx('Não foi possível copiar.'), 'error');
    }
  };

  const inviteLink = (code: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/login?invite=${encodeURIComponent(code)}`;

  // O CSV respeita os filtros da tela: sem filtro sai a lista completa; com país, só aquele país/região.
  const exportHref = (path: string, params: Record<string, string>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    return `${path}?${query.toString()}`;
  };
  const countryLabel = (country: string | null) => country ?? 'Não informado';
  const exportScope = [
    waitlistScope === 'br' ? 'Brasil' : waitlistScope === 'external' ? 'Externo' : '',
    waitlistCountry === NO_COUNTRY ? 'sem país' : waitlistCountry,
  ].filter(Boolean).join(' · ');
  const waitlistExportLabel = exportScope ? `Exportar CSV: ${exportScope}` : 'Exportar CSV: lista completa';

  const invitesTotalPages = Math.max(1, Math.ceil(invitesTotal / PAGE_SIZE));
  const waitlistTotalPages = Math.max(1, Math.ceil(waitlistTotal / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-1.5 text-2xl font-extrabold tracking-tight text-ink">{tx('Convites')}<InfoTip text={tx('Gerencie a lista de espera e o acesso ao Private Beta.')} /></h1>
          <p className="mt-1 text-sm text-slate-500">{tx(TAB_DESCRIPTION[tab])}</p>
        </div>
        {tab === 'forms' ? null : (
          <Button iconLeft={<Plus size={16} />} onClick={() => setShowCreate(true)}>
            {tx('Gerar convite')}
          </Button>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <Tabs
          items={[
            { value: 'invites', label: 'Convites' },
            { value: 'waitlist', label: 'Lista de espera' },
            { value: 'forms', label: 'Entradas de formulários' },
          ]}
          value={tab}
          onChange={(value) => setTab(value as InvitesTab)}
        />
      </div>

      {tab === 'forms' ? (
        <FormSubmissionsSection
          onOpenWaitlist={(email) => {
            setWaitlistSearch(email);
            setWaitlistSource('');
            setWaitlistScope('');
            setWaitlistStatus('');
            setWaitlistCountry('');
            setWaitlistPage(1);
            setTab('waitlist');
          }}
        />
      ) : null}

      {tab === 'forms' ? null : tab === 'invites' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <input
                type="text"
                value={invitesSearch}
                onChange={(event) => {
                  setInvitesSearch(event.target.value);
                  setInvitesPage(1);
                }}
                placeholder={tx('Buscar por email...')}
                className="w-full rounded-2xl border border-slate-100 bg-surface py-2.5 pl-10 pr-4 text-sm shadow-sm focus:border-brand-300 focus:outline-none"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            </div>
            <select
              value={invitesStatus}
              onChange={(event) => {
                setInvitesStatus(event.target.value);
                setInvitesPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm"
            >
              <option value="">{tx('Todos os status')}</option>
              <option value="ACTIVE">{tx('Ativo')}</option>
              <option value="USED">{tx('Utilizado')}</option>
              <option value="EXPIRED">{tx('Expirado')}</option>
              <option value="REVOKED">{tx('Revogado')}</option>
            </select>
            <a
              href={exportHref('/api/admin/invites/export', { status: invitesStatus, q: invitesSearch })}
              download
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <Download size={15} aria-hidden /> {tx('Exportar CSV')}
            </a>
          </div>

          <p className="text-xs font-semibold text-slate-500" aria-live="polite">
            {invitesTotal} {invitesTotal === 1 ? 'registro' : 'registros'}
            {invitesStatus || invitesSearch ? tx('com os filtros atuais') : ''}
          </p>

          {invitesLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : invites.length === 0 ? (
            <EmptyState icon={<Ticket size={28} />} title={tx('Nenhum convite encontrado')} description={tx('Gere um convite para liberar o acesso de novos usuários.')} />
          ) : (
            <div className="overflow-x-auto rounded-card bg-surface shadow-sm">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                    <th className="px-4 py-3">Nº</th>
                    <th className="px-4 py-3">{tx('Email')}</th>
                    <th className="px-4 py-3">{tx('Status')}</th>
                    <th className="px-4 py-3">{tx('Usos')}</th>
                    <th className="px-4 py-3">{tx('Criado em')}</th>
                    <th className="px-4 py-3">{tx('Expira')}</th>
                    <th className="px-4 py-3">{tx('Ações')}</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((invite) => (
                    <tr key={invite.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-500">{formatNumber(invite.number)}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">{invite.email ?? tx('Sem email vinculado')}</p>
                        {invite.waitlistEntry ? (
                          <p className="text-xs text-slate-400">{tx('Lista de espera:')} {invite.waitlistEntry.email}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={STATUS_TONE[invite.status]}>{STATUS_LABEL[invite.status]}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {invite.usedCount}/{invite.usageLimit}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDate(invite.createdAt)}</td>
                      <td className="px-4 py-3 text-slate-500">{formatDate(invite.expiresAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openDetail(invite.id)}
                            className="rounded-full px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50"
                          >
                            {tx('Detalhes')}
                          </button>
                          {invite.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => void handleRevoke(invite.id)}
                              className="rounded-full px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
                            >
                              {tx('Revogar')}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {invitesTotalPages > 1 ? (
            <div className="flex justify-center">
              <Pagination page={invitesPage} totalPages={invitesTotalPages} onChange={setInvitesPage} />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
          <SegmentedControl
            legend={tx('Região do cadastro')}
            value={waitlistScope}
            onChange={(value) => {
              setWaitlistScope(value);
              setWaitlistPage(1);
            }}
            options={[
              { value: '', label: tx('Todos') },
              { value: 'external', label: tx('Externo') },
              { value: 'br', label: tx('Brasil') },
            ]}
          />
          </div>
          <SegmentedControl
            legend={tx('Origem do cadastro')}
            value={waitlistSource}
            onChange={(value) => {
              setWaitlistSource(value);
              setWaitlistPage(1);
            }}
            options={[
              { value: '', label: `${tx('Todos')} (${sourceCounts.all})` },
              { value: 'community', label: `${tx('Comunidade')} (${sourceCounts.community})` },
              { value: 'business', label: `${tx('Empresas')} (${sourceCounts.business})` },
              { value: NO_SOURCE, label: `${tx('Origem não registrada')} (${sourceCounts.none})` },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <input
                type="text"
                value={waitlistSearch}
                onChange={(event) => {
                  setWaitlistSearch(event.target.value);
                  setWaitlistPage(1);
                }}
                placeholder={tx('Buscar por nome ou email...')}
                className="w-full rounded-2xl border border-slate-100 bg-surface py-2.5 pl-10 pr-4 text-sm shadow-sm focus:border-brand-300 focus:outline-none"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            </div>
            <select
              value={waitlistStatus}
              onChange={(event) => {
                setWaitlistStatus(event.target.value);
                setWaitlistPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm"
            >
              <option value="">{tx('Todos')}</option>
              <option value="PENDING">{tx('Aguardando')}</option>
              <option value="INVITED">{tx('Convidado')}</option>
              <option value="ACTIVE">{tx('Cadastrado')}</option>
            </select>
            <select
              aria-label={tx('Filtrar por país ou região')}
              value={waitlistCountry}
              onChange={(event) => {
                setWaitlistCountry(event.target.value);
                setWaitlistPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm"
            >
              <option value="">{tx('Todos os países')}</option>
              {waitlistCountries.map((item) => (
                <option key={item.country ?? NO_COUNTRY} value={item.country ?? NO_COUNTRY}>
                  {countryLabel(item.country)} ({item.count})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowRelease(true)}
              title={tx('Libera a lista pendente por país e quantidade. Não depende do filtro de origem.')}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-500 px-3 py-2.5 text-sm font-bold text-white transition hover:brightness-105"
            >
              <Mail size={15} aria-hidden /> {tx('Liberar acesso')}
            </button>
            <a
              href={exportHref('/api/admin/waitlist/export', { status: waitlistStatus, country: waitlistCountry, q: waitlistSearch, scope: waitlistScope })}
              download
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <Download size={15} aria-hidden /> {waitlistExportLabel}
            </a>
          </div>

          <p className="text-xs text-slate-500">{tx('Liberar acesso vale para a lista pendente por país e quantidade; o filtro de origem não se aplica a ele.')}</p>

          <p className="text-xs font-semibold text-slate-500" aria-live="polite">
            {waitlistTotal} {waitlistTotal === 1 ? 'registro' : 'registros'}
            {waitlistStatus || waitlistSearch || waitlistCountry || waitlistSource || waitlistScope ? ` ${tx('com os filtros atuais (de')} ${waitlistOverallTotal} ${tx('no total)')}` : ''}
          </p>

          {waitlistLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : waitlist.length === 0 ? (
            <EmptyState icon={<Users size={28} />} title={tx('Nenhum interessado encontrado')} description={tx('A lista de espera está vazia para os filtros selecionados.')} />
          ) : (
            <div className="overflow-x-auto rounded-card bg-surface shadow-sm">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                    <th className="px-4 py-3">Nº</th>
                    <th className="px-4 py-3">{tx('Nome')}</th>
                    <th className="px-4 py-3">{tx('Email')}</th>
                    <th className="px-4 py-3">{tx('País')}</th>
                    <th className="px-4 py-3">{tx('Origem')}</th>
                    <th className="px-4 py-3">{tx('Status')}</th>
                    <th className="px-4 py-3">{tx('Data')}</th>
                    <th className="px-4 py-3">{tx('Ações')}</th>
                  </tr>
                </thead>
                <tbody>
                  {waitlist.map((entry) => (
                    <tr key={entry.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-500">{formatNumber(entry.number)}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{entry.name ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{entry.email}</td>
                      <td className="px-4 py-3 text-slate-500">{entry.country ?? '—'}</td>
                      <td className="px-4 py-3">
                        {entry.sources.length === 0 ? (
                          <span className="text-xs text-slate-400">{tx('Origem não registrada')}</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {entry.sources.map((item) => (
                              <Badge key={item} tone={item === 'business' ? 'destaque' : 'primary'}>{tx(SOURCE_LABEL[item] ?? item)}</Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={entry.status === 'ACTIVE' ? 'success' : entry.status === 'INVITED' ? 'primary' : 'neutro'}>
                          {WAITLIST_LABEL[entry.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDate(entry.createdAt)}</td>
                      <td className="px-4 py-3">
                        {entry.status === 'PENDING' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCreateForm((current) => ({ ...current, email: entry.email, waitlistEntryId: entry.id }));
                              setShowCreate(true);
                            }}
                            className="rounded-full px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50"
                          >
                            {tx('Convidar')}
                          </button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-400">{entry.invites[0] ? tx('Convite emitido') : '—'}</span>
                            {entry.status === 'INVITED' ? (
                              <button
                                type="button"
                                onClick={() => setResendTarget({ id: entry.id, email: entry.email })}
                                className="rounded-full px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50"
                              >
                                {tx('Reenviar e-mail')}
                              </button>
                            ) : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {waitlistTotalPages > 1 ? (
            <div className="flex justify-center">
              <Pagination page={waitlistPage} totalPages={waitlistTotalPages} onChange={setWaitlistPage} />
            </div>
          ) : null}
        </div>
      )}

      <ReleaseAccessModal
        open={showRelease}
        onClose={() => setShowRelease(false)}
        countries={waitlistCountries}
        initialCountry={waitlistCountry}
        onDone={() => void loadWaitlist()}
      />
      <ReleaseAccessModal
        open={Boolean(resendTarget)}
        onClose={() => setResendTarget(null)}
        countries={[]}
        initialCountry=""
        resend={resendTarget ? { entryId: resendTarget.id, email: resendTarget.email } : undefined}
        onDone={() => void loadWaitlist()}
      />

      {/* Create modal */}
      <Modal
        open={showCreate}
        onClose={() => {
          setShowCreate(false);
          setCreatedCode(null);
        }}
        title={createdCode ? tx('Convite gerado') : tx('Gerar convite')}
        description={createdCode ? tx('Copie o código agora. Ele não poderá ser recuperado depois.') : tx('Defina os parâmetros do convite.')}
        footer={
          createdCode ? (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowCreate(false)}>
                {tx('Fechar')}
              </Button>
              <Button iconLeft={<Copy size={15} />} onClick={() => void copyText(createdCode, 'Código')}>
                {tx('Copiar código')}
              </Button>
              <Button iconLeft={<Link2 size={15} />} onClick={() => void copyText(inviteLink(createdCode), 'Link')}>
                {tx('Copiar link')}
              </Button>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowCreate(false)}>
                {tx('Cancelar')}
              </Button>
              <Button type="submit" form="invite-create-form" loading={creating}>
                {tx('Gerar')}
              </Button>
            </div>
          )
        }
      >
        {createdCode ? (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 p-6 text-center">
              <p className="text-2xl font-extrabold tracking-widest text-brand-700">{createdCode}</p>
            </div>
            <p className="text-center text-xs text-slate-400">
              {tx('Link:')} <span className="break-all text-slate-500">{inviteLink(createdCode)}</span>
            </p>
          </div>
        ) : (
          <form id="invite-create-form" onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">{tx('Email (opcional)')}</label>
              <Input
                type="email"
                value={createForm.email}
                onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))}
                placeholder={tx('email@exemplo.com')}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">{tx('Limite de usos')}</label>
                <Input
                  type="number"
                  min="1"
                  max="100"
                  value={createForm.usageLimit}
                  onChange={(event) => setCreateForm((current) => ({ ...current, usageLimit: event.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">{tx('Expiração (opcional)')}</label>
                <Input
                  type="datetime-local"
                  value={createForm.expiresAt}
                  onChange={(event) => setCreateForm((current) => ({ ...current, expiresAt: event.target.value }))}
                />
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Detail modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={tx('Detalhes do convite')}
        description={tx('Histórico de utilização e informações do convite.')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDetail(null)}>
              {tx('Fechar')}
            </Button>
            {detail?.status === 'ACTIVE' ? (
              <Button variant="destructive" onClick={() => void handleRevoke(detail.id)}>
                {tx('Revogar')}
              </Button>
            ) : null}
          </div>
        }
      >
        {detailLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : detail ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-slate-400">{tx('Status')}</p>
                <Badge tone={STATUS_TONE[detail.status]}>{STATUS_LABEL[detail.status]}</Badge>
              </div>
              <div>
                <p className="text-xs text-slate-400">{tx('Usos')}</p>
                <p className="font-semibold text-slate-800">{detail.usedCount}/{detail.usageLimit}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">{tx('Email')}</p>
                <p className="font-semibold text-slate-800">{detail.email ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">{tx('Criado por')}</p>
                <p className="font-semibold text-slate-800">{detail.createdBy?.name ?? detail.createdBy?.email ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">{tx('Criado em')}</p>
                <p className="font-semibold text-slate-800">{formatDate(detail.createdAt)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">{tx('Expira')}</p>
                <p className="font-semibold text-slate-800">{formatDate(detail.expiresAt)}</p>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">{tx('Histórico de utilização')}</p>
              {detail.usages.length === 0 ? (
                <p className="text-sm text-slate-400">{tx('Nenhum uso registrado.')}</p>
              ) : (
                <ul className="space-y-2">
                  {detail.usages.map((usage) => (
                    <li key={usage.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-semibold text-slate-700">{usage.user.name ?? usage.user.email ?? tx('Usuário')}</span>
                      <span className="text-xs text-slate-400">{formatDate(usage.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default InvitesSection;