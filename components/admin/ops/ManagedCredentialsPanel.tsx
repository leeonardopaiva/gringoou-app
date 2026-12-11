'use client';

import React, { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formFieldClassName } from '@/components/ui/FormField';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { getUserErrorMessage } from '@/lib/user-error';
import { formatWhen, OpsState, Panel, opsRequest, useOpsData } from './shared';

type Provider = {
  id: string;
  name: string;
  description: string;
  fields: Array<{ name: string; label: string; secret: boolean; required: boolean }>;
  source: 'panel' | 'env' | 'disabled' | 'error' | 'none';
  current: Record<string, string> | null;
  candidate: Record<string, string> | null;
  candidateTestOk: boolean | null;
  hasPanelActive: boolean;
  hasPrevious: boolean;
  disabled: boolean;
  version: number;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
};

const SOURCE: Record<Provider['source'], string> = {
  panel: 'Configurada no painel',
  env: 'Variável de ambiente',
  disabled: 'Desativada',
  error: 'Não foi possível ler',
  none: 'Não configurada',
};

function ProviderCard({ provider, canSave, reload }: { provider: Provider; canSave: boolean; reload: () => Promise<void> }) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (action: string, confirmation?: string) => {
    if (confirmation && !window.confirm(tx(confirmation))) return;
    setBusy(action);
    try {
      const result = await opsRequest<{ ok: boolean; message?: string }>('/api/admin/integrations/vault', {
        method: 'POST',
        body: { provider: provider.id, action, expectedVersion: provider.version, ...(action === 'save' ? { fields: values } : {}) },
      });
      showToast(result.message ? tx(result.message) : tx('Feito.'), result.ok ? 'success' : 'error');
      if (action === 'save') setValues({});
      await reload();
    } catch (problem) {
      showToast(getUserErrorMessage(problem, 'Não foi possível concluir agora.'), 'error');
      await reload();
    } finally {
      setBusy(null);
    }
  };

  const action = (name: string, label: string, confirmation?: string, variant: 'primary' | 'secondary' | 'ghost' = 'secondary') => (
    <Button size="sm" variant={variant} loading={busy === name} disabled={Boolean(busy)} onClick={() => void run(name, confirmation)}>{tx(label)}</Button>
  );

  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{provider.name}</h3>
          <p className="text-xs text-slate-500">{tx(provider.description)}</p>
        </div>
        <Badge tone={provider.source === 'panel' || provider.source === 'env' ? 'success' : provider.source === 'none' ? 'neutro' : 'erro'} className="normal-case tracking-normal">{tx(SOURCE[provider.source])}</Badge>
      </div>

      {provider.current && Object.values(provider.current).some(Boolean) ? (
        <p className="text-xs text-slate-600">{tx('Em uso')}: {provider.fields.map((field) => `${tx(field.label)} = ${provider.current?.[field.name] || '-'}`).join(' · ')}</p>
      ) : null}
      {provider.candidate ? (
        <p className="text-xs font-semibold text-amber-800">
          {tx('Aguardando ativação')}: {provider.fields.map((field) => provider.candidate?.[field.name] || '-').join(' · ')}
          {provider.candidateTestOk === true ? ` · ${tx('testada com sucesso')}` : provider.candidateTestOk === false ? ` · ${tx('teste falhou')}` : ` · ${tx('ainda não testada')}`}
        </p>
      ) : null}
      {provider.lastTestAt ? <p className="text-xs text-slate-400">{tx('Último teste')}: {formatWhen(provider.lastTestAt)} · {provider.lastTestMessage ? tx(provider.lastTestMessage) : ''}</p> : null}

      {canSave ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {provider.fields.map((field) => (
            <label key={field.name} className="flex flex-col gap-1 text-xs font-bold text-slate-500">
              {tx(field.label)}
              <input
                type={field.secret ? 'password' : 'text'}
                autoComplete="off"
                value={values[field.name] ?? ''}
                placeholder={tx('Em branco mantém o atual')}
                onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                className={formFieldClassName('default', 'h-10 px-3 text-sm')}
              />
            </label>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canSave && Object.values(values).some(Boolean) ? action('save', 'Salvar para testar', undefined, 'primary') : null}
        {provider.candidate || provider.source === 'panel' || provider.source === 'env' ? action('test', 'Testar conexão') : null}
        {provider.candidate && provider.candidateTestOk ? action('activate', 'Ativar', 'Ativar a nova credencial? Ela passa a ser usada em até 30 segundos.', 'primary') : null}
        {provider.candidate ? action('discard', 'Descartar', undefined, 'ghost') : null}
        {provider.hasPrevious ? action('rollback', 'Voltar à anterior', 'Voltar para a credencial anterior do painel?') : null}
        {provider.hasPanelActive ? action('use-env', 'Usar a variável de ambiente', 'Deixar de usar a credencial do painel e voltar à variável de ambiente?', 'ghost') : null}
        {provider.disabled
          ? action('enable', 'Reativar')
          : action('disable', 'Desativar', 'Desativar esta integração? A variável de ambiente também deixa de ser usada.', 'ghost')}
      </div>
    </li>
  );
}

/** Credenciais que podem ser trocadas sem deploy. As demais seguem por variável de ambiente (lista abaixo). */
export default function ManagedCredentialsPanel() {
  const { tx } = useLanguage();
  const { data, error, loading, reload } = useOpsData<{ vaultAvailable: boolean; providers: Provider[] }>('/api/admin/integrations/vault');

  return (
    <Panel title="Credenciais gerenciáveis sem deploy">
      <OpsState loading={loading && !data} error={error} onRetry={reload}>
        {data ? (
          <div className="space-y-3">
            {!data.vaultAvailable ? (
              <Alert tone="atencao" title={tx('Cofre desligado')} description={tx('Sem INTEGRATIONS_MASTER_KEY no servidor, o painel não guarda credenciais. As variáveis de ambiente continuam valendo.')} />
            ) : null}
            <ul className="space-y-3">
              {data.providers.map((provider) => <ProviderCard key={provider.id} provider={provider} canSave={data.vaultAvailable} reload={reload} />)}
            </ul>
          </div>
        ) : null}
      </OpsState>
    </Panel>
  );
}
