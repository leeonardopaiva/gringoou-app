'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import { Button, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/feedback/ToastProvider';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { PurgeLeftovers, hasLeftovers, type Leftovers } from '@/components/admin/PurgeLeftovers';
import { AckCheckbox } from '@/components/admin/AckCheckbox';
import { UserPurgeSummary, type PurgePreview } from '@/components/admin/UserPurgeSummary';

type UserSummary = { id: string; name: string | null; username: string | null; email: string | null };
type Impact = { confirmationValue: string };

export default function UserDeletionModal({ target, onClose, onDeleted }: {
  target: UserSummary;
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [impact, setImpact] = useState<Impact | null>(null);
  const [preview, setPreview] = useState<PurgePreview | null>(null);
  const [transferCandidates, setTransferCandidates] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferToUserId, setTransferToUserId] = useState('');
  const [deleteBusinessIds, setDeleteBusinessIds] = useState<string[]>([]);
  const [paymentsConfirmed, setPaymentsConfirmed] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [leftovers, setLeftovers] = useState<Leftovers | null>(null);
  const [references, setReferences] = useState<string[]>([]);

  // A prévia é refeita quando muda a escolha de "apagar também", para a contagem bater com a execução.
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(deleteBusinessIds.map((id) => ['deleteBusiness', id]));
    if (transferToUserId) query.set('transferTo', transferToUserId);
    setLoading(true);
    setPaymentsConfirmed(false);
    void fetch(`/api/admin/users/${target.id}?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível analisar a exclusão.'));
        setImpact(payload.impact);
        setPreview(payload.preview);
        setTransferCandidates(Array.isArray(payload.transferCandidates) ? payload.transferCandidates : []);
        setLoading(false);
      })
      .catch((loadError) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
        setError(getUserErrorMessage(loadError, 'Não foi possível analisar a exclusão.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [target.id, deleteBusinessIds, transferToUserId]);

  const isProtected = Boolean(preview?.protectedUsers.length);
  const hasTransfer = Boolean(transferToUserId);
  const paymentsBlocked = Boolean(preview?.paidPayments.some((payment) => payment.blocked));
  const needsPaymentConfirmation = Boolean(preview?.paidPayments.length);
  const canDelete = Boolean(
    impact && preview && !loading && !isProtected && !paymentsBlocked && acknowledged &&
    confirmation === impact.confirmationValue && (!needsPaymentConfirmation || paymentsConfirmed),
  );

  const submit = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    setError(null);
    setReferences([]);
    try {
      const response = await fetch(`/api/admin/users/${target.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation,
          transferToUserId: transferToUserId || undefined,
          deleteBusinessIds: hasTransfer ? [] : deleteBusinessIds,
          deleteOwnedContent: acknowledged,
          confirmTestPayments: paymentsConfirmed,
          // O que a prévia mostrou: a exclusão recusa apagar qualquer coisa fora desta lista.
          expected: preview?.manifest,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setReferences(payload?.references ?? []);
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível excluir o usuário.'));
      }
      await onDeleted();
      showToast(hasTransfer ? tx('Usuário excluído e propriedades transferidas.') : tx('Usuário e dados vinculados excluídos.'), 'success');
      const pending: Leftovers = { images: payload?.deletion?.images?.leftover ?? [] };
      if (hasLeftovers(pending)) setLeftovers(pending);
      else onClose();
    } catch (deleteError) {
      setError(getUserErrorMessage(deleteError, 'Não foi possível excluir o usuário.'));
    } finally {
      setDeleting(false);
    }
  };

  const description = target.name || target.email || target.username || target.id;
  const close = deleting ? () => undefined : onClose;

  if (leftovers) {
    return (
      <Modal open onClose={onClose} title={tx('Exclusão concluída')} description={description} className="max-w-xl">
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><CheckCircle2 size={20} className="shrink-0" />{tx('Usuário e dados vinculados excluídos.')}</div>
          <PurgeLeftovers leftovers={leftovers} />
          <div className="flex justify-end"><Button onClick={onClose}>{tx('Fechar')}</Button></div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={close} title={tx('Exclusão total de usuário')} description={description} className="max-w-2xl">
      {loading && !preview ? <div className="space-y-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /><div className="h-32 animate-pulse rounded-2xl bg-slate-100" /></div> : null}
      {error ? <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{tx(error)}{references.length ? <span className="mt-1 block break-all font-mono text-xs">{references.join(', ')}</span> : null}</div> : null}
      {isProtected ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><ShieldAlert size={20} className="shrink-0 text-amber-600" /><p className="text-sm text-amber-900"><strong>{tx('Usuário protegido.')}</strong> {tx('Administradores não podem ser excluídos. Mude o papel do usuário antes.')}</p></div>
          <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>{tx('Fechar')}</Button></div>
        </div>
      ) : impact && preview ? (
        <div className="space-y-5">
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} /><div><p className="font-bold text-amber-900">{tx('Revise o impacto antes de continuar')}</p><p className="mt-1 text-sm text-amber-800">{tx('A exclusão é permanente e não pode ser desfeita.')}</p></div></div>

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
              <span className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700"><ArrowRightLeft size={17} />{tx('Transferir propriedades antes de excluir')}</span>
              <Select value={transferToUserId} onChange={(event) => { setTransferToUserId(event.target.value); setAcknowledged(false); }}>
                <option value="">{tx('Não transferir (exclusão total)')}</option>
                {transferCandidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name || candidate.username || tx('Usuário')} · {candidate.email || tx('Sem email')}</option>)}
              </Select>
            </label>
          ) : (
            <button type="button" className="flex items-center gap-2 text-xs font-bold text-slate-500 underline underline-offset-4 hover:text-slate-700" onClick={() => setShowTransfer(true)}><ArrowRightLeft size={14} />{tx('Prefiro transferir as propriedades para outra pessoa')}</button>
          )}

          <AckCheckbox checked={acknowledged} onChange={setAcknowledged} title={tx('Estou ciente de que a exclusão é permanente')} description={tx('Revisei o que será apagado, inclusive o impacto em outras pessoas.')} />

          <label className="block"><span className="text-sm font-bold text-slate-700">{tx('Digite')} <code className="rounded bg-slate-100 px-1.5 py-0.5">{impact.confirmationValue}</code> {tx('para confirmar')}</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" /></label>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={onClose} disabled={deleting}>{tx('Cancelar')}</Button><Button className="!bg-red-600 hover:!bg-red-700" onClick={() => void submit()} disabled={!canDelete} loading={deleting}>{tx('Excluir usuário')}</Button></div>
        </div>
      ) : null}
    </Modal>
  );
}
