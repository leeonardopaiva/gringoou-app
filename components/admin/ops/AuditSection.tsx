'use client';

import React, { useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { formatWhen, OpsPage, OpsState, Select, useOpsData } from './shared';

type Page = {
  total: number;
  page: number;
  pageSize: number;
  entries: Array<{ id: string; at: string; actor: string; actorRole: string; action: string; targetType: string; targetIds: string[]; result: string; reason: string | null; meta: Record<string, unknown> | null }>;
};

export default function AuditSection() {
  const { tx } = useLanguage();
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useOpsData<Page>(`/api/admin/audit?page=${page}${action ? `&action=${action}` : ''}`);

  return (
    <OpsPage title="Auditoria" description="Quem fez o quê no painel. Só leitura. Os erros técnicos ficam no Sentry.">
      <Select
        label="Tipo de ação"
        value={action}
        onChange={(value) => { setPage(1); setAction(value); }}
        options={[['', 'Todas'], ['permissions.', 'Permissões'], ['breaker.', 'Funcionalidades'], ['integration.', 'Integrações'], ['feedback.', 'Feedbacks'], ['user.', 'Usuários'], ['content.', 'Conteúdo'], ['bulk.', 'Exclusões em lote'], ['access.denied', 'Acessos recusados']]}
      />
      <OpsState loading={loading && !data} error={error} onRetry={reload}>
        {data ? (
          data.entries.length ? (
            <>
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-surface">
                {data.entries.map((row) => (
                  <li key={row.id} className="px-4 py-3 text-sm">
                    <p className="flex flex-wrap justify-between gap-2"><span className="font-mono font-bold text-slate-900">{row.action}</span><span className="text-xs text-slate-400">{formatWhen(row.at)}</span></p>
                    <p className="text-xs text-slate-500">
                      {row.actor} ({row.actorRole}) · {row.targetType}{row.targetIds.length ? `: ${row.targetIds.slice(0, 4).join(', ')}${row.targetIds.length > 4 ? '…' : ''}` : ''}
                      {row.result !== 'success' ? ` · ${row.result === 'denied' ? tx('recusado') : tx('falhou')}` : ''}
                      {row.reason ? ` · ${row.reason}` : ''}
                    </p>
                    {row.meta ? <p className="break-words text-xs text-slate-400">{Object.entries(row.meta).map(([key, value]) => `${key}=${String(value)}`).join(' · ')}</p> : null}
                  </li>
                ))}
              </ul>
              {data.total > data.pageSize ? <Pagination page={page} totalPages={Math.ceil(data.total / data.pageSize)} onChange={setPage} /> : null}
            </>
          ) : (
            <p className="text-sm text-slate-500">{tx('Nada registrado ainda.')}</p>
          )
        ) : null}
      </OpsState>
    </OpsPage>
  );
}
