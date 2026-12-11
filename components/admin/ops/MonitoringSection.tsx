'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Copy, ExternalLink, RefreshCcw } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import type { Incident, IncidentDetail } from '@/lib/sentry-api';
import { getUserErrorMessage } from '@/lib/user-error';
import { formatWhen, OpsPage, OpsState, Panel, opsRequest, Select } from './shared';

type List =
  | { available: true; incidents: Incident[]; nextCursor: string | null; fetchedAt: string; stale: boolean; warning: string | null; projects: string[] }
  | { available: false; code: string; message: string };
type Detail =
  | { available: true; detail: IncidentDetail; diagnostic: string; reports: Array<{ id: string; title: string | null; category: string; status: string }> }
  | { available: false; message: string };

const initial = { period: '14d', environment: 'production', status: 'unresolved', level: '', priority: '', project: '', sort: 'date', module: '' };

export default function MonitoringSection() {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [filters, setFilters] = useState(initial);
  const [cursor, setCursor] = useState('');
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    // O módulo é filtrado aqui na tela (aproximação pela rota); os demais filtros vão para o Sentry.
    const { module: _module, ...remote } = filters;
    const params = new URLSearchParams(Object.entries({ ...remote, cursor, ...(refresh ? { refresh: '1' } : {}) }).filter(([, value]) => value));
    try {
      setData(await opsRequest<List>(`/api/admin/monitoring?${params}`));
      setError(null);
    } catch (problem) {
      setError(getUserErrorMessage(problem, 'Não foi possível carregar.'));
    } finally {
      setLoading(false);
    }
    // `module` não refaz a consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.period, filters.environment, filters.status, filters.level, filters.priority, filters.project, filters.sort, cursor]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (key: keyof typeof initial) => (value: string) => {
    if (key !== 'module') setCursor('');
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const incidents = data?.available ? data.incidents : [];
  const modules = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of incidents) if (item.module) totals.set(item.module, (totals.get(item.module) ?? 0) + item.events);
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [incidents]);
  const visible = filters.module ? incidents.filter((item) => item.module === filters.module) : incidents;
  const series = useMemo(() => {
    const totals = new Map<number, number>();
    for (const item of visible) for (const [at, count] of item.series) totals.set(at, (totals.get(at) ?? 0) + count);
    return [...totals.entries()].sort((a, b) => a[0] - b[0]);
  }, [visible]);
  const peak = Math.max(1, ...series.map(([, count]) => count));
  const users = visible.map((item) => item.usersAffected).filter((value): value is number => value !== null);

  const open = async (incident: Incident) => {
    setOpening(incident.id);
    try {
      setDetail(await opsRequest<Detail>(`/api/admin/monitoring/${incident.id}?environment=${encodeURIComponent(filters.environment)}`));
    } catch (problem) {
      showToast(getUserErrorMessage(problem, 'Não foi possível abrir o incidente.'), 'error');
    } finally {
      setOpening(null);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(tx('Diagnóstico copiado.'), 'success');
    } catch {
      showToast(tx('Não foi possível copiar. Selecione o texto e copie manualmente.'), 'error');
    }
  };

  return (
    <OpsPage
      title="Monitoramento"
      description="Incidentes agrupados pelo Sentry. Resolver, atribuir e investigar a fundo continua sendo feito lá."
      actions={<Button variant="secondary" size="sm" disabled={loading} onClick={() => void load(true)}><RefreshCcw size={14} className={`mr-1.5 inline ${loading ? 'animate-spin' : ''}`} />{tx('Atualizar')}</Button>}
    >
      <div className="flex flex-wrap gap-3">
        <Select label="Período" value={filters.period} onChange={set('period')} options={[['24h', '24 horas'], ['7d', '7 dias'], ['14d', '14 dias'], ['30d', '30 dias']]} />
        <Select label="Ambiente" value={filters.environment} onChange={set('environment')} options={[['production', 'Produção'], ['preview', 'Preview'], ['development', 'Desenvolvimento'], ['all', 'Todos']]} />
        <Select label="Status" value={filters.status} onChange={set('status')} options={[['unresolved', 'Não resolvidos'], ['new', 'Novos'], ['regressed', 'Voltaram a ocorrer'], ['escalating', 'Aumentando'], ['resolved', 'Resolvidos'], ['archived', 'Arquivados'], ['all', 'Todos']]} />
        <Select label="Severidade" value={filters.level} onChange={set('level')} options={[['', 'Todas'], ['fatal', 'Fatal'], ['error', 'Erro'], ['warning', 'Aviso'], ['info', 'Informação']]} />
        <Select label="Prioridade" value={filters.priority} onChange={set('priority')} options={[['', 'Todas'], ['high', 'Alta'], ['medium', 'Média'], ['low', 'Baixa']]} />
        {data?.available && data.projects.length > 1 ? <Select label="Projeto" value={filters.project} onChange={set('project')} options={[['', 'Todos'], ...data.projects.map((item): [string, string] => [item, item])]} /> : null}
        <Select label="Ordenar por" value={filters.sort} onChange={set('sort')} options={[['date', 'Mais recentes'], ['new', 'Primeira ocorrência'], ['freq', 'Mais eventos'], ['user', 'Mais usuários']]} />
        {modules.length ? <Select label="Módulo" value={filters.module} onChange={set('module')} options={[['', 'Todos'], ...modules.map(([name]): [string, string] => [name, name])]} /> : null}
      </div>

      <OpsState loading={loading && !data} error={error} onRetry={() => void load()}>
        {data?.available === false ? (
          <Alert tone="info" title={tx(data.message)} description={tx('Nada na rede social depende desta tela.')}>
            <Link href="/admin/integrations" className="text-sm font-semibold underline">{tx('Abrir integrações')}</Link>
          </Alert>
        ) : data ? (
          <>
            {data.stale || data.warning ? <Alert tone="atencao" title={tx('Dados desatualizados')} description={data.warning ? tx(data.warning) : undefined} /> : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Panel title="Incidentes nesta página"><p className="text-2xl font-extrabold">{visible.length}</p></Panel>
              <Panel title="Eventos desses incidentes"><p className="text-2xl font-extrabold">{visible.reduce((sum, item) => sum + item.events, 0)}</p></Panel>
              <Panel title="Usuários afetados">
                <p className="text-2xl font-extrabold">{users.length ? Math.max(...users) : tx('Indisponível')}</p>
                <p className="text-xs text-slate-500">{users.length ? tx('Maior número em um único incidente.') : tx('O app não identifica usuários no Sentry.')}</p>
              </Panel>
            </div>

            {series.length > 1 ? (
              <Panel title="Eventos por período (incidentes listados)">
                <div className="flex h-24 items-end gap-0.5" role="img" aria-label={tx('Gráfico de eventos por período')}>
                  {series.map(([at, count]) => <span key={at} title={`${formatWhen(new Date(at * 1000).toISOString())}: ${count}`} className="flex-1 rounded-t bg-brand-500" style={{ height: `${Math.max(2, (count / peak) * 100)}%` }} />)}
                </div>
              </Panel>
            ) : null}

            {modules.length ? (
              <Panel title="Módulos mais afetados (pela rota)">
                <p className="text-sm text-slate-700">{modules.slice(0, 6).map(([name, total]) => `${name} (${total})`).join(' · ')}</p>
              </Panel>
            ) : null}

            {visible.length ? (
              <ul className="space-y-3">
                {visible.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-slate-200 bg-surface p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-bold text-slate-900">{item.title}</p>
                        {item.message ? <p className="truncate text-xs text-slate-500">{item.message}</p> : null}
                        <p className="text-xs text-slate-500">
                          {item.shortId} · {item.project} · {item.environment ?? tx('todos os ambientes')} · {item.level} · {tx('prioridade')} {item.priority ?? '-'} · {item.status}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.events} {tx('eventos')} · {tx('usuários')}: {item.usersAffected ?? tx('indisponível')} · {tx('primeira')} {formatWhen(item.firstSeen)} · {tx('última')} {formatWhen(item.lastSeen)}
                          {item.assignee ? ` · ${tx('responsável')}: ${item.assignee}` : ''}{item.release ? ` · release ${item.release}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button size="sm" variant="secondary" loading={opening === item.id} onClick={() => void open(item)}>{tx('Diagnóstico')}</Button>
                        {item.link ? <a href={item.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 underline"><ExternalLink size={14} />Sentry</a> : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">{tx('Nenhum incidente com esses filtros.')}</p>
            )}
            <div className="flex gap-2">
              {cursor ? <Button size="sm" variant="ghost" onClick={() => setCursor('')}>{tx('Primeira página')}</Button> : null}
              {data.nextCursor ? <Button size="sm" variant="secondary" onClick={() => setCursor(data.nextCursor!)}>{tx('Próxima página')}</Button> : null}
              <p className="ml-auto text-xs text-slate-400">{tx('Atualizado em')} {formatWhen(data.fetchedAt)}</p>
            </div>
          </>
        ) : null}
      </OpsState>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.available ? detail.detail.incident.shortId : tx('Diagnóstico')}
        footer={detail?.available ? <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDetail(null)}>{tx('Fechar')}</Button><Button onClick={() => void copy(detail.diagnostic)}><Copy size={14} className="mr-1.5 inline" />{tx('Copiar diagnóstico técnico')}</Button></div> : undefined}
      >
        {detail?.available ? (
          <div className="space-y-3">
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-wash-1 p-3 text-xs text-slate-700">{detail.diagnostic}</pre>
            {detail.reports.length ? <p className="text-xs text-slate-500"><Link className="underline" href="/admin/feedback">{detail.reports.length} {tx('relato(s) vinculado(s)')}</Link></p> : null}
          </div>
        ) : detail ? <p className="text-sm text-slate-600">{tx(detail.message)}</p> : null}
      </Modal>
    </OpsPage>
  );
}
