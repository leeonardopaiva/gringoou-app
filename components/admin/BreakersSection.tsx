'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { FieldLabel, formFieldClassName } from '@/components/ui/FormField';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { BreakerCard, type BreakerView } from './BreakerCard';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';

type ApiBreaker = BreakerView & { group: string };

/** Admin > Funcionalidades (administrador raiz): pausa e religa funções sem deploy, com motivo e confirmação. */
export default function BreakersSection() {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [items, setItems] = useState<ApiBreaker[]>([]);
  const [groups, setGroups] = useState<Record<string, string>>({});
  const [storage, setStorage] = useState<'upstash' | 'memory' | null>(null);
  const [reasonMax, setReasonMax] = useState(300);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<ApiBreaker | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/breakers', { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar as funcionalidades.'));
      setItems(payload.breakers ?? []);
      setGroups(payload.groups ?? {});
      setStorage(payload.storage ?? null);
      setReasonMax(payload.reasonMax ?? 300);
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível carregar as funcionalidades.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, ApiBreaker[]>();
    for (const item of items) map.set(item.group, [...(map.get(item.group) ?? []), item]);
    return [...map.entries()];
  }, [items]);

  const pausing = Boolean(target && !target.paused);
  const reasonOk = !pausing || reason.trim().length > 0;

  const openConfirm = (item: BreakerView) => {
    setTarget(items.find((candidate) => candidate.key === item.key) ?? null);
    setReason('');
  };

  const confirm = async () => {
    if (!target || saving || !reasonOk) return;
    setSaving(true);
    try {
      const response = await fetch('/api/admin/breakers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: target.key, paused: pausing, reason: pausing ? reason.trim() : null }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível salvar agora.'));
      showToast(pausing ? tx('Pausado.') : tx('Religado.'), 'success');
      setTarget(null);
      await load();
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível salvar agora.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-h2 font-bold text-foreground">{tx('Funcionalidades')}</h1>
        <p className="text-sm text-slate-600">{tx('Pause ou religue funções sem deploy. Pausar nunca apaga o que já existe. Cada mudança fica registrada com o motivo; para restringir só um perfil, use Perfis e permissões.')}</p>
      </header>

      {storage === 'memory' ? (
        <Alert tone="atencao" title={tx('Armazenamento sem Upstash')} description={tx('O estado vale só nesta instância do servidor e some ao reiniciar. Configure o Upstash para que a pausa valha em todo o site.')} />
      ) : null}

      {loading ? (
        <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
      ) : (
        grouped.map(([group, list]) => (
          <section key={group} aria-labelledby={`breaker-group-${group}`} className="space-y-3">
            <h2 id={`breaker-group-${group}`} className="text-xs font-extrabold uppercase tracking-wide text-slate-500">{tx(groups[group] ?? group)}</h2>
            <ul className="space-y-3">
              {list.map((item) => (
                <BreakerCard key={item.key} item={item} onToggle={openConfirm} busy={saving} />
              ))}
            </ul>
          </section>
        ))
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => (saving ? undefined : setTarget(null))}
        title={target ? (pausing ? `${tx('Pausar')}: ${tx(target.label)}` : `${tx('Religar')}: ${tx(target.label)}`) : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTarget(null)} disabled={saving}>{tx('Cancelar')}</Button>
            <Button loading={saving} disabled={!reasonOk} onClick={() => void confirm()}>{pausing ? tx('Pausar agora') : tx('Religar agora')}</Button>
          </div>
        }
      >
        {target ? (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed text-slate-700">{pausing ? tx(target.effect) : tx('A função volta a funcionar normalmente.')}</p>
            {pausing ? (
              <div className="space-y-1.5">
                <FieldLabel htmlFor="breaker-reason">{tx('Motivo (obrigatório)')}</FieldLabel>
                <textarea id="breaker-reason" value={reason} maxLength={reasonMax} onChange={(event) => setReason(event.target.value)} rows={3} className={formFieldClassName('default', 'h-auto py-3')} />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
