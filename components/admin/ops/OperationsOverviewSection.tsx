'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { formatWhen, OpsPage, OpsState, Panel, useOpsData } from './shared';

type Overview = {
  pausedFeatures: Array<{ key: string; label: string }>;
  integrations: { configured: number; total: number; attention: string[]; pendingValidation: string[]; failing: string[] };
  feedback: { new: number; inProgress: number };
  lastPolicy: { version: number; at: string; note: string | null } | null;
  recentActions: Array<{ id: string; action: string; targetType: string; result: string; at: string }>;
  monitoring:
    | { available: true; incidents: Array<{ id: string; shortId: string; title: string; events: number; lastSeen: string | null }>; fetchedAt: string; stale: boolean }
    | { available: false; message: string };
};

function Stat({ href, label, value, hint, alert }: { href: string; label: string; value: string; hint?: string; alert?: boolean }) {
  const { tx } = useLanguage();
  return (
    <Link href={href} className={`rounded-2xl border bg-surface p-4 transition hover:bg-slate-50 ${alert ? 'border-amber-300' : 'border-slate-200'}`}>
      <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">{tx(label)}</p>
      <p className="mt-1 text-2xl font-extrabold text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </Link>
  );
}

export default function OperationsOverviewSection() {
  const { tx } = useLanguage();
  const { data, error, loading, reload } = useOpsData<Overview>('/api/admin/operations');

  return (
    <OpsPage title="Visão geral" description="O que pede atenção agora.">
      <OpsState loading={loading && !data} error={error} onRetry={reload}>
        {data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat href="/admin/features" label="Funções pausadas" value={String(data.pausedFeatures.length)} alert={data.pausedFeatures.length > 0} hint={data.pausedFeatures.map((item) => tx(item.label)).join(', ') || tx('Tudo ativo.')} />
              <Stat href="/admin/integrations" label="Integrações configuradas" value={`${data.integrations.configured}/${data.integrations.total}`} alert={data.integrations.failing.length + data.integrations.attention.length > 0}
                hint={[
                  data.integrations.failing.length ? `${tx('Com falha')}: ${data.integrations.failing.join(', ')}` : '',
                  data.integrations.attention.length ? `${tx('Incompletas')}: ${data.integrations.attention.join(', ')}` : '',
                  data.integrations.pendingValidation.length ? `${tx('Aguardando ativação')}: ${data.integrations.pendingValidation.join(', ')}` : '',
                ].filter(Boolean).join(' · ') || undefined} />
              <Stat href="/admin/feedback" label="Relatos novos" value={String(data.feedback.new)} alert={data.feedback.new > 0} hint={`${data.feedback.inProgress} ${tx('em andamento')}`} />
            </div>

            <Panel title="Incidentes de alta prioridade (produção)">
              {data.monitoring.available === false ? (
                <p className="text-sm text-slate-500">{tx(data.monitoring.message)} <Link className="underline" href="/admin/integrations">{tx('Abrir integrações')}</Link></p>
              ) : data.monitoring.incidents.length ? (
                <>
                  <ul className="divide-y divide-slate-100">
                    {data.monitoring.incidents.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <Link href="/admin/monitoring" className="min-w-0 flex-1 truncate font-semibold text-slate-900 hover:underline">{item.shortId} · {item.title}</Link>
                        <span className="text-xs text-slate-500">{item.events} {tx('eventos')} · {formatWhen(item.lastSeen)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-slate-400">{tx('Atualizado em')} {formatWhen(data.monitoring.fetchedAt)}{data.monitoring.stale ? ` · ${tx('desatualizado')}` : ''}</p>
                </>
              ) : (
                <p className="text-sm text-slate-500">{tx('Nenhum incidente de alta prioridade no período.')}</p>
              )}
            </Panel>

            <div className="grid gap-3 md:grid-cols-2">
              <Panel title="Permissões">
                {data.lastPolicy ? (
                  <p className="text-sm text-slate-700">{tx('Versão')} {data.lastPolicy.version} · {formatWhen(data.lastPolicy.at)}{data.lastPolicy.note ? ` · ${data.lastPolicy.note}` : ''}</p>
                ) : (
                  <p className="text-sm text-slate-500">{tx('Padrão do código: nenhum bloqueio publicado.')}</p>
                )}
                <Link href="/admin/permissions" className="mt-2 inline-block text-sm font-semibold underline">{tx('Abrir a matriz')}</Link>
              </Panel>
              <Panel title="Últimas ações administrativas">
                {data.recentActions.length ? (
                  <ul className="space-y-1 text-xs text-slate-600">
                    {data.recentActions.map((item) => (
                      <li key={item.id} className="flex justify-between gap-2"><span className="truncate font-mono">{item.action}{item.result !== 'success' ? ` (${item.result})` : ''}</span><span className="shrink-0 text-slate-400">{formatWhen(item.at)}</span></li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">{tx('Nada registrado ainda.')}</p>
                )}
              </Panel>
            </div>
          </>
        ) : null}
      </OpsState>
    </OpsPage>
  );
}
