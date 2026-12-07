'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { Button, Modal, Select, Textarea } from '@/components/ui';
import { AckCheckbox } from '@/components/admin/AckCheckbox';
import { UserPurgeSummary, type PurgePreview } from '@/components/admin/UserPurgeSummary';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { PurgeLeftovers, hasLeftovers, type Leftovers } from '@/components/admin/PurgeLeftovers';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { BULK_DELETE_MAX_USERS } from '@/lib/admin-purge-limits';

type Candidate = { id: string; name: string | null; username: string | null; email: string | null };
type Result = { id: string; label: string; ok: boolean; error?: string; references?: string[] };

/**
 * Excluir vários usuários de uma vez. Mostra o que será apagado, deixa os administradores de fora e pede a
 * confirmação "EXCLUIR N". Transferir para outra pessoa é uma opção secundária.
 */
export default function BulkUserDeletionModal({ userIds, onClose, onDone }: { userIds: string[]; onClose: () => void; onDone: () => void | Promise<void> }) {
  const { tx } = useLanguage();
  const [preview, setPreview] = useState<PurgePreview | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferToUserId, setTransferToUserId] = useState('');
  const [deleteBusinessIds, setDeleteBusinessIds] = useState<string[]>([]);
  const [paymentsConfirmed, setPaymentsConfirmed] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [leftovers, setLeftovers] = useState<Leftovers>({ images: [] });

  const post = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/admin/users/bulk-delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível concluir a exclusão.'));
    return payload;
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPaymentsConfirmed(false);
    if (userIds.length > BULK_DELETE_MAX_USERS) {
      setError(`Selecione até ${BULK_DELETE_MAX_USERS} usuários por vez.`);
      setLoading(false);
      return undefined;
    }
    post({ userIds, dryRun: true, deleteBusinessIds, transferToUserId: transferToUserId || undefined })
      .then((payload) => {
        if (cancelled) return;
        setPreview(payload.preview);
        setCandidates(payload.transferCandidates ?? []);
        setLoading(false);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(getUserErrorMessage(loadError, 'Não foi possível analisar a exclusão.'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteBusinessIds, transferToUserId]);

  const total = preview?.users.length ?? 0;
  const phrase = `EXCLUIR ${total}`;
  const hasTransfer = Boolean(transferToUserId);
  const needsPaymentConfirmation = Boolean(preview?.paidPayments.length);
  const canDelete = Boolean(preview) && !loading && total > 0 && acknowledged && confirmation.trim() === phrase && (!needsPaymentConfirmation || paymentsConfirmed);

  const submit = async () => {
    if (!preview || !canDelete || deleting) return;
    setDeleting(true);
    setError(null);
    setProgress(0);
    const collected: Result[] = [];
    const outside: Leftovers = { images: [] };
    let pending = preview.users.map((user) => user.id);
    try {
      // A rota respeita o tempo máximo do servidor e devolve quem faltou; seguimos até acabar.
      while (pending.length) {
        const payload = await post({
          userIds: pending,
          confirmation: `EXCLUIR ${pending.length}`,
          transferToUserId: transferToUserId || undefined,
          deleteBusinessIds: hasTransfer ? [] : deleteBusinessIds,
          deleteOwnedContent: acknowledged,
          confirmTestPayments: paymentsConfirmed,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          // O que a prévia mostrou: a exclusão recusa apagar qualquer coisa fora desta lista.
          expected: preview.manifest,
        });
        const batch: Result[] = payload.results ?? [];
        collected.push(...batch);
        outside.images.push(...(payload.imagesLeft ?? []));
        setProgress(collected.length);
        pending = batch.length ? (payload.remaining ?? []) : [];
      }
      setResults(collected);
      setLeftovers(outside);
      await onDone();
    } catch (deleteError) {
      setError(getUserErrorMessage(deleteError, 'Não foi possível excluir os usuários.'));
      if (collected.length) {
        setResults(collected);
        setLeftovers(outside);
        await onDone();
      }
    } finally {
      setDeleting(false);
    }
  };

  const close = () => (deleting ? undefined : onClose());

  if (results) {
    const failed = results.filter((item) => !item.ok);
    return (
      <Modal open onClose={close} title={tx('Exclusão concluída')} description={`${results.length - failed.length} ${tx('de')} ${total} ${tx('usuários excluídos')}`} className="max-w-xl">
        <div className="space-y-4">
          {error ? <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</div> : null}
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
            <CheckCircle2 size={20} className="shrink-0" /> {results.length - failed.length} {tx('usuários excluídos')}
          </div>
          {failed.length ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="mb-2 flex items-center gap-2 font-bold"><XCircle size={18} /> {failed.length} {tx('não foram excluídos')}</p>
              <ul className="space-y-1">
                {failed.map((item) => <li key={item.id}><strong>{item.label}</strong>: {tx(item.error ?? 'Não foi possível excluir este usuário.')}{item.references?.length ? <span className="block break-all font-mono text-xs">{item.references.join(', ')}</span> : null}</li>)}
              </ul>
            </div>
          ) : null}
          {hasLeftovers(leftovers) ? <PurgeLeftovers leftovers={leftovers} /> : null}
          <div className="flex justify-end"><Button onClick={onClose}>{tx('Fechar')}</Button></div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={close} title={tx('Excluir usuários selecionados')} description={`${userIds.length} ${userIds.length === 1 ? tx('usuário selecionado') : tx('usuários selecionados')}`} className="max-w-2xl">
      {loading && !preview ? <div className="space-y-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /></div> : null}
      {error ? <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</div> : null}
      {preview ? (
        <div className="space-y-5">
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} />
            <p className="text-sm text-amber-800">{tx('A exclusão é permanente e não pode ser desfeita.')}</p>
          </div>

          {preview.protectedUsers.length ? (
            <div className="flex gap-3 rounded-2xl border border-sky-100 bg-sky-50 p-4">
              <ShieldAlert size={20} className="shrink-0 text-sky-600" />
              <p className="text-sm text-sky-900"><strong>{preview.protectedUsers.length} {tx('protegido(s), fora desta exclusão:')}</strong> {preview.protectedUsers.map((user) => user.label).join(', ')}. {tx('Administradores não podem ser excluídos. Mude o papel do usuário antes.')}</p>
            </div>
          ) : null}

          {total ? (
            <>
              <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 text-sm">
                {preview.users.map((item) => (
                  <li key={item.id} className="px-3 py-2">
                    <p className="font-semibold text-slate-800">{item.label}</p>
                    {item.email ? <p className="break-all text-xs text-slate-500">{item.email}</p> : null}
                    {item.blocked ? <p className="mt-0.5 text-xs font-bold text-red-700">{tx('Bloqueado: pagamento de produção ou de origem não confirmada.')}</p> : null}
                    <p className="mt-0.5 text-xs text-slate-600">{tx('Negócios')}: <strong>{item.businesses}</strong> · {tx('Contas Ads')}: <strong>{item.adAccounts}</strong> · {tx('Pagamentos')}: <strong>{item.paidPayments}</strong></p>
                  </li>
                ))}
              </ul>

              {hasTransfer ? (
                <p className="rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">{tx('Com transferência, negócios, eventos, vagas, moradias, grupos e contas Ads sem outro responsável passam para a pessoa escolhida. Dados pessoais, posts e interações do usuário são removidos, e os históricos ficam sem identificação.')}</p>
              ) : null}
              {true ? (
                <div className={loading ? 'opacity-60' : undefined}>
                  <UserPurgeSummary
                    preview={preview}
                    deleteBusinessIds={deleteBusinessIds}
                    onToggleBusiness={(businessId, checked) => setDeleteBusinessIds((current) => (checked ? [...current, businessId] : current.filter((id) => id !== businessId)))}
                    canChoose={!hasTransfer}
                    paymentsConfirmed={paymentsConfirmed}
                    onConfirmPayments={setPaymentsConfirmed}
                    busy={loading || deleting}
                  />
                </div>
              ) : null}

              {showTransfer ? (
                <label className="block">
                  <span className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700"><ArrowRightLeft size={17} />{tx('Transferir negócios, eventos, grupos e contas Ads para')}</span>
                  <Select value={transferToUserId} onChange={(event) => { setTransferToUserId(event.target.value); setAcknowledged(false); }}>
                    <option value="">{tx('Não transferir (exclusão total)')}</option>
                    {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name || candidate.email || candidate.username}{candidate.username ? ` (@${candidate.username})` : ''}</option>)}
                  </Select>
                </label>
              ) : (
                <button type="button" className="flex items-center gap-2 text-xs font-bold text-slate-500 underline underline-offset-4 hover:text-slate-700" onClick={() => setShowTransfer(true)}><ArrowRightLeft size={14} />{tx('Prefiro transferir as propriedades para outra pessoa')}</button>
              )}

              <AckCheckbox checked={acknowledged} onChange={setAcknowledged} title={tx('Estou ciente de que a exclusão é permanente')} description={tx('Revisei o que será apagado, inclusive o impacto em outras pessoas.')} />

              <label className="block">
                <span className="text-sm font-bold text-slate-700">{tx('Digite')} <code className="rounded bg-slate-100 px-1.5 py-0.5">{phrase}</code> {tx('para confirmar')}</span>
                <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-surface px-4 text-sm focus:border-red-400 focus:outline-none" />
              </label>

              <label className="block">
                <span className="text-sm font-bold text-slate-700">{tx('Motivo (opcional, fica no registro da equipe)')}</span>
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} rows={2} className="mt-2 min-h-0" />
              </label>
            </>
          ) : null}

          {deleting && progress ? <p className="text-sm font-semibold text-slate-600" role="status">{progress} {tx('de')} {total} {tx('usuários excluídos')}</p> : null}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose} disabled={deleting}>{tx('Cancelar')}</Button>
            {total ? (
              <Button className="!bg-red-600 hover:!bg-red-700" onClick={() => void submit()} disabled={!canDelete} loading={deleting}>
                {tx('Excluir')} {total} {total === 1 ? tx('usuário') : tx('usuários')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
