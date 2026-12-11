'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { formFieldClassName } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { FEEDBACK_CATEGORIES, FEEDBACK_MODULES, FEEDBACK_PRIORITIES, FEEDBACK_STATUSES } from '@/lib/feedback';
import { getUserErrorMessage } from '@/lib/user-error';
import { formatWhen, OpsPage, OpsState, opsRequest, Select, useOpsData } from './shared';

type Item = {
  id: string;
  category: keyof typeof FEEDBACK_CATEGORIES;
  status: keyof typeof FEEDBACK_STATUSES;
  priority: keyof typeof FEEDBACK_PRIORITIES;
  title: string | null;
  message: string;
  module: keyof typeof FEEDBACK_MODULES | null;
  assigneeId: string | null;
  internalNotes: string | null;
  duplicateOfId: string | null;
  sentryIssueId: string | null;
  sentryEventId: string | null;
  context: { path?: string; release?: string | null; environment?: string | null } | null;
  createdAt: string;
  similarIds: string[];
  user: { id: string; name: string | null; username: string | null; role: string };
};
type Page = { total: number; page: number; pageSize: number; counts: Record<string, number>; assignees: Array<{ id: string; name: string | null }>; items: Item[] };
type History = { entries: Array<{ id: string; action: string; actor: string; at: string; meta: Record<string, string> | null }> };

const entries = (map: Record<string, string>): Array<[string, string]> => Object.entries(map);

export default function FeedbackSection() {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [filters, setFilters] = useState({ q: '', status: '', category: '', priority: '', module: '', sort: '' });
  const [page, setPage] = useState(1);
  const query = new URLSearchParams(Object.entries({ ...filters, page: String(page) }).filter(([, value]) => value)).toString();
  const { data, error, loading, reload } = useOpsData<Page>(`/api/admin/feedback?${query}`);
  const [editing, setEditing] = useState<Item | null>(null);
  const [history, setHistory] = useState<History['entries']>([]);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof filters) => (value: string) => {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };
  const patch = (changes: Partial<Item>) => setEditing((current) => (current ? { ...current, ...changes } : current));

  const open = (item: Item) => {
    setEditing(item);
    setHistory([]);
    void opsRequest<History>(`/api/admin/audit?target=${item.id}`).then((payload) => setHistory(payload.entries)).catch(() => undefined);
  };

  const save = async () => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const { status, priority, assigneeId, internalNotes, duplicateOfId, sentryIssueId } = editing;
      await opsRequest(`/api/admin/feedback/${editing.id}`, { method: 'PATCH', body: { status, priority, assigneeId, internalNotes, duplicateOfId, sentryIssueId } });
      showToast(tx('Relato atualizado.'), 'success');
      setEditing(null);
      await reload();
    } catch (problem) {
      showToast(getUserErrorMessage(problem, 'Não foi possível salvar agora.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const field = formFieldClassName('default', 'h-10 px-3 text-sm');

  return (
    <OpsPage title="Feedbacks" description="Problemas e sugestões sobre o produto. Denúncias de conteúdo e de pessoas continuam em Moderação.">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-bold text-slate-500">{tx('Buscar')}<input value={filters.q} onChange={(event) => set('q')(event.target.value)} className={field} /></label>
        <Select label="Status" value={filters.status} onChange={set('status')} options={[['', 'Todos'], ...entries(FEEDBACK_STATUSES)]} />
        <Select label="Categoria" value={filters.category} onChange={set('category')} options={[['', 'Todas'], ...entries(FEEDBACK_CATEGORIES)]} />
        <Select label="Prioridade" value={filters.priority} onChange={set('priority')} options={[['', 'Todas'], ...entries(FEEDBACK_PRIORITIES)]} />
        <Select label="Módulo" value={filters.module} onChange={set('module')} options={[['', 'Todos'], ...entries(FEEDBACK_MODULES)]} />
        <Select label="Ordenar por" value={filters.sort} onChange={set('sort')} options={[['', 'Mais recentes'], ['oldest', 'Mais antigos'], ['priority', 'Prioridade']]} />
      </div>

      <OpsState loading={loading && !data} error={error} onRetry={reload}>
        {data ? (
          <>
            <p className="text-xs text-slate-500">{data.total} {tx('relatos')} · {data.counts.NEW ?? 0} {tx('novos')} · {data.counts.IN_PROGRESS ?? 0} {tx('em andamento')}</p>
            {data.items.length ? (
              <ul className="space-y-3">
                {data.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-bold text-slate-900">{item.title || item.message.slice(0, 90)}</p>
                      <p className="line-clamp-2 text-xs text-slate-600">{item.message}</p>
                      <p className="text-xs text-slate-500">
                        {tx(FEEDBACK_CATEGORIES[item.category])} · {tx(FEEDBACK_STATUSES[item.status])} · {tx(FEEDBACK_PRIORITIES[item.priority])}
                        {item.module ? ` · ${tx(FEEDBACK_MODULES[item.module] ?? item.module)}` : ''} · {item.user.name ?? item.user.username ?? '-'} · {formatWhen(item.createdAt)}
                        {item.sentryIssueId ? ` · Sentry ${item.sentryIssueId}` : ''}{item.duplicateOfId ? ` · ${tx('duplicado')}` : item.similarIds.length ? ` · ${item.similarIds.length} ${tx('parecido(s)')}` : ''}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => open(item)}>{tx('Abrir')}</Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">{tx('Nenhum relato com esses filtros.')}</p>
            )}
            {data.total > data.pageSize ? <Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /> : null}
          </>
        ) : null}
      </OpsState>

      <Modal
        open={Boolean(editing)}
        onClose={() => (saving ? undefined : setEditing(null))}
        title={editing?.title || tx('Relato')}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" disabled={saving} onClick={() => setEditing(null)}>{tx('Cancelar')}</Button><Button loading={saving} onClick={() => void save()}>{tx('Salvar')}</Button></div>}
      >
        {editing ? (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto text-sm">
            <p className="whitespace-pre-wrap text-slate-700">{editing.message}</p>
            {editing.context?.path || editing.sentryEventId ? (
              <p className="text-xs text-slate-500">
                {editing.context?.path ? `${tx('Rota')}: ${editing.context.path}` : ''}{editing.context?.release ? ` · release ${editing.context.release}` : ''}{editing.context?.environment ? ` · ${editing.context.environment}` : ''}
                {editing.sentryEventId ? ` · ${tx('Evento do Sentry')}: ${editing.sentryEventId}` : ''}
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Status" value={editing.status} onChange={(value) => patch({ status: value as Item['status'] })} options={entries(FEEDBACK_STATUSES)} />
              <Select label="Prioridade" value={editing.priority} onChange={(value) => patch({ priority: value as Item['priority'] })} options={entries(FEEDBACK_PRIORITIES)} />
              <Select label="Responsável" value={editing.assigneeId ?? ''} onChange={(value) => patch({ assigneeId: value || null })} options={[['', 'Ninguém'], ...(data?.assignees ?? []).map((person): [string, string] => [person.id, person.name ?? person.id])]} />
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">{tx('Incidente no Sentry')}<input value={editing.sentryIssueId ?? ''} onChange={(event) => patch({ sentryIssueId: event.target.value.trim() || null })} className={field} /></label>
            </div>
            {editing.similarIds.length || editing.duplicateOfId ? (
              <Select label="Duplicado de" value={editing.duplicateOfId ?? ''} onChange={(value) => patch({ duplicateOfId: value || null })} options={[['', 'Não é duplicado'], ...[...new Set([...(editing.duplicateOfId ? [editing.duplicateOfId] : []), ...editing.similarIds])].map((id): [string, string] => [id, id])]} />
            ) : null}
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">{tx('Observações internas')}<textarea rows={3} maxLength={4000} value={editing.internalNotes ?? ''} onChange={(event) => patch({ internalNotes: event.target.value || null })} className={formFieldClassName('default', 'h-auto py-3 text-sm')} /></label>
            {history.length ? (
              <div>
                <p className="text-xs font-extrabold uppercase text-slate-500">{tx('Histórico')}</p>
                <ul className="mt-1 space-y-1 text-xs text-slate-500">
                  {history.map((row) => <li key={row.id}>{formatWhen(row.at)} · {row.actor} · {row.meta?.fields ?? row.action}{row.meta?.statusTo ? ` → ${row.meta.statusTo}` : ''}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </OpsPage>
  );
}
