'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Minus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formFieldClassName } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { diffDenials, roleAllows, type Denials, type PermissionDefinition, type PolicyChange, type RoleKey } from '@/lib/authz/catalog';
import { getUserErrorMessage } from '@/lib/user-error';
import { formatWhen, OpsPage, OpsState, Panel, opsRequest, Select, useOpsData } from './shared';

type Matrix = {
  version: number;
  denials: Denials;
  roles: Array<{ key: RoleKey; label: string; users: number }>;
  permissions: PermissionDefinition[];
  history: Array<{ version: number; at: string; by: string | null; note: string | null; changes: PolicyChange[]; denials: Denials }>;
};

export default function PermissionsSection() {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const { data, error, loading, reload } = useOpsData<Matrix>('/api/admin/permissions');
  const [draft, setDraft] = useState<Denials>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setDraft(data.denials);
  }, [data]);

  const changes = useMemo(() => (data ? diffDenials(data.denials, draft) : []), [data, draft]);
  const categories = useMemo(() => [...new Set(data?.permissions.map((item) => item.category) ?? [])], [data]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.permissions ?? []).filter((item) => (!category || item.category === category) && (!term || `${item.label} ${item.description} ${item.key}`.toLowerCase().includes(term)));
  }, [data, search, category]);

  const toggle = (role: RoleKey, key: string) =>
    setDraft((current) => {
      const list = new Set(current[role] ?? []);
      if (list.has(key)) list.delete(key);
      else list.add(key);
      const next = { ...current, [role]: [...list].sort() };
      if (!list.size) delete next[role];
      return next;
    });

  const label = (key: string) => data?.permissions.find((item) => item.key === key)?.label ?? key;
  const roleLabel = (key: RoleKey) => data?.roles.find((item) => item.key === key)?.label ?? key;

  const publish = async () => {
    if (!data || saving) return;
    setSaving(true);
    try {
      await opsRequest('/api/admin/permissions', { method: 'POST', body: { denials: draft, expectedVersion: data.version, note: note.trim() || null } });
      showToast(tx('Permissões publicadas. Valem a partir da próxima ação de cada pessoa.'), 'success');
      setReviewing(false);
      setNote('');
      await reload();
    } catch (problem) {
      showToast(getUserErrorMessage(problem, 'Não foi possível salvar agora.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OpsPage title="Perfis e permissões" description="Marcado = o perfil pode. Desmarcar bloqueia na hora de publicar. O painel só restringe o que o código já permite; dono do conteúdo, região e suspensão continuam valendo. O Super Administrador nunca é restringido.">
      <OpsState loading={loading && !data} error={error} onRetry={reload}>
        {data ? (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-bold text-slate-500">
                {tx('Buscar')}
                <input value={search} onChange={(event) => setSearch(event.target.value)} className={formFieldClassName('default', 'h-10 text-sm')} />
              </label>
              <Select label="Categoria" value={category} onChange={setCategory} options={[['', 'Todas'], ...categories.map((item): [string, string] => [item, item])]} />
              <Button disabled={!changes.length} onClick={() => setReviewing(true)}>{tx('Revisar alterações')} ({changes.length})</Button>
              <Button variant="ghost" disabled={!changes.length} onClick={() => setDraft(data.denials)}>{tx('Descartar')}</Button>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-surface">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left">
                    <th scope="col" className="sticky left-0 bg-surface p-3 text-xs font-extrabold uppercase text-slate-500">{tx('Permissão')}</th>
                    {data.roles.map((role) => (
                      <th key={role.key} scope="col" className="w-28 p-3 text-center text-xs font-extrabold text-slate-700">
                        {tx(role.label)}
                        <span className="block font-medium text-slate-400">{role.users} {tx('contas')}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {categories.filter((item) => visible.some((permission) => permission.category === item)).map((item) => (
                    <React.Fragment key={item}>
                      <tr><th scope="colgroup" colSpan={data.roles.length + 1} className="bg-wash-1 px-3 py-1.5 text-left text-[11px] font-extrabold uppercase tracking-wide text-slate-500">{tx(item)}</th></tr>
                      {visible.filter((permission) => permission.category === item).map((permission) => (
                        <tr key={permission.key} className="border-b border-slate-100 last:border-0">
                          <th scope="row" className="sticky left-0 w-44 min-w-44 bg-surface p-3 text-left font-normal sm:w-auto">
                            <span className="block font-bold text-slate-900">{tx(permission.label)}{permission.protected ? <Lock size={12} aria-label={tx('Protegida')} className="ml-1 inline text-slate-400" /> : null}</span>
                            <span className="block text-xs text-slate-500">{tx(permission.description)}</span>
                            {permission.requires ? <span className="block text-xs text-slate-400">{tx('Depende de')}: {tx(label(permission.requires))}</span> : null}
                          </th>
                          {data.roles.map((role) => {
                            const holds = permission.roles.includes(role.key);
                            if (permission.protected) {
                              return <td key={role.key} className="p-3 text-center"><Lock size={14} aria-label={tx('Só o Super Administrador')} className="inline text-slate-300" /></td>;
                            }
                            if (!holds) {
                              return <td key={role.key} className="p-3 text-center"><Minus size={14} aria-label={tx('Não se aplica a este perfil')} className="inline text-slate-300" /></td>;
                            }
                            const blocked = draft[role.key]?.includes(permission.key) ?? false;
                            const inherited = !blocked && !roleAllows(role.key, permission.key, draft);
                            const changed = changes.some((change) => change.role === role.key && change.permission === permission.key);
                            return (
                              <td key={role.key} className={`p-3 text-center ${changed ? 'bg-amber-50' : ''}`}>
                                <input type="checkbox" checked={!blocked && !inherited} disabled={inherited} onChange={() => toggle(role.key, permission.key)} aria-label={`${tx(role.label)}: ${tx(permission.label)}`} className="h-4 w-4 accent-[var(--color-brand-500)]" />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <Panel title="Histórico">
              {data.history.length ? (
                <ul className="divide-y divide-slate-100">
                  {data.history.map((item) => (
                    <li key={item.version} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{tx('Versão')} {item.version}{item.version === data.version ? ` (${tx('em vigor')})` : ''}</p>
                        <p className="text-xs text-slate-500">{formatWhen(item.at)}{item.by ? ` · ${item.by}` : ''} · {tx('Alterações')}: {item.changes.length}{item.note ? ` · ${item.note}` : ''}</p>
                      </div>
                      {item.version !== data.version ? (
                        <Button size="sm" variant="secondary" onClick={() => { setDraft(item.denials); setNote(`${tx('Restaurar versão')} ${item.version}`); }}>{tx('Restaurar')}</Button>
                      ) : null}
                    </li>
                  ))}
                  {data.version > 0 ? (
                    <li className="flex items-center justify-between gap-2 py-2 text-sm">
                      <p className="font-semibold text-slate-900">{tx('Padrão original (sem bloqueios)')}</p>
                      <Button size="sm" variant="secondary" onClick={() => { setDraft({}); setNote(tx('Voltar ao padrão original')); }}>{tx('Restaurar')}</Button>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{tx('Padrão do código: nenhum bloqueio publicado.')}</p>
              )}
            </Panel>

            <Modal
              open={reviewing}
              onClose={() => (saving ? undefined : setReviewing(false))}
              title={tx('Revisar alterações')}
              footer={
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" disabled={saving} onClick={() => setReviewing(false)}>{tx('Cancelar')}</Button>
                  <Button loading={saving} disabled={!changes.length} onClick={() => void publish()}>{tx('Publicar')}</Button>
                </div>
              }
            >
              <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
                {changes.map((change) => (
                  <li key={`${change.role}:${change.permission}`} className="flex justify-between gap-3">
                    <span>{tx(roleLabel(change.role))} · {tx(label(change.permission))} <span className="text-xs text-slate-400">({data.roles.find((role) => role.key === change.role)?.users ?? 0} {tx('contas')})</span></span>
                    <strong className={change.effect === 'blocked' ? 'text-red-700' : 'text-emerald-700'}>{change.effect === 'blocked' ? tx('Bloquear') : tx('Liberar')}</strong>
                  </li>
                ))}
              </ul>
              <label className="mt-4 flex flex-col gap-1 text-xs font-bold text-slate-500">
                {tx('Motivo (opcional)')}
                <textarea value={note} maxLength={300} rows={2} onChange={(event) => setNote(event.target.value)} className={formFieldClassName('default', 'h-auto py-3 text-sm')} />
              </label>
            </Modal>
          </>
        ) : null}
      </OpsState>
    </OpsPage>
  );
}
