'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useToast } from '@/components/feedback/ToastProvider';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { PurgeLeftovers, hasLeftovers, type Leftovers } from '@/components/admin/PurgeLeftovers';
import { AckCheckbox } from '@/components/admin/AckCheckbox';
import { PaymentsPanel } from '@/components/admin/UserPurgeSummary';
import type { BusinessPurgePreview } from '@/lib/business-purge';

type Props = {
  target: { id: string; name: string };
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
};

type Totals = BusinessPurgePreview['totals'];

/** Cada ramo: o item principal (se houver) e o que depende dele. */
const BRANCHES: Array<{ id: string; title: string; parent?: keyof Totals; children: Array<[keyof Totals, string]> }> = [
  { id: 'event', title: 'Eventos do negócio', parent: 'event', children: [['eventRating', 'Avaliações de eventos'], ['eventFavorite', 'Favoritos em eventos']] },
  { id: 'job', title: 'Vagas do negócio', parent: 'job', children: [['jobComment', 'Comentários em vagas']] },
  { id: 'post', title: 'Posts do negócio', parent: 'communityPost', children: [['postComment', 'Comentários em posts'], ['postReaction', 'Reações'], ['postReport', 'Denúncias de posts'], ['communityPostPreference', 'Posts salvos ou ocultos']] },
  { id: 'conversation', title: 'Conversas do negócio', parent: 'marketplaceConversation', children: [['marketplaceMessage', 'Mensagens'], ['conversationState', 'Preferências de conversas']] },
  { id: 'ads', title: 'Conta Ads', parent: 'adAccount', children: [['banner', 'Banners e campanhas'], ['adPayment', 'Pagamentos de anúncios'], ['adCharge', 'Cobranças de anúncios'], ['adImpression', 'Impressões de anúncios'], ['bannerRegistration', 'Cadastros em banners'], ['adNotification', 'Avisos de anúncios'], ['adCouponRedemption', 'Usos de cupom'], ['adAccountUser', 'Vínculos com contas Ads'], ['analyticsEvent', 'Eventos de análise']] },
];

const Row = ({ label, count, note }: { label: string; count?: number; note?: string }) => (
  <li className="relative flex items-center gap-2 py-1 text-sm text-slate-600 before:absolute before:-left-4 before:top-3 before:h-px before:w-3 before:bg-slate-200">
    <span>{label}</span>
    {count !== undefined ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">{count}</span> : null}
    {note ? <span className="text-xs text-slate-500">· {note}</span> : null}
  </li>
);

const Branch = ({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) => (
  <details open className="group">
    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
      <ChevronRight size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
      <strong className="text-sm text-slate-900">{title}</strong>
      {count ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">{count}</span> : null}
    </summary>
    <ul className="ml-[11px] space-y-0.5 border-l border-slate-200 pl-4">{children}</ul>
  </details>
);

/** Exclusão de um único negócio e do que está ligado a ele: o usuário responsável continua ativo. */
export default function BusinessDeletionModal({ target, onClose, onDeleted }: Props) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [preview, setPreview] = useState<BusinessPurgePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [paymentsConfirmed, setPaymentsConfirmed] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [leftovers, setLeftovers] = useState<Leftovers | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/admin/businesses/${target.id}/purge`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível analisar a exclusão.'));
        setPreview(payload.preview);
        setLoading(false);
      })
      .catch((loadError) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
        setError(getUserErrorMessage(loadError, 'Não foi possível analisar a exclusão.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [target.id]);

  const paymentsBlocked = Boolean(preview?.paidPayments.some((payment) => payment.blocked));
  const needsPaymentConfirmation = Boolean(preview?.paidPayments.length);
  const canDelete = Boolean(
    preview && !loading && !paymentsBlocked && acknowledged && confirmation === preview.business.slug && (!needsPaymentConfirmation || paymentsConfirmed),
  );

  const submit = async () => {
    if (!preview || !canDelete || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/businesses/${target.id}/purge`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        // O que a prévia mostrou: a exclusão recusa apagar qualquer coisa fora desta lista.
        body: JSON.stringify({ confirmation, confirmTestPayments: paymentsConfirmed, expected: preview.manifest }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível excluir o negócio.'));
      await onDeleted();
      showToast(tx('Negócio excluído. O usuário continua ativo.'), 'success');
      const pending: Leftovers = { images: payload?.deletion?.images?.leftover ?? [] };
      if (hasLeftovers(pending)) setLeftovers(pending);
      else onClose();
    } catch (deleteError) {
      setError(getUserErrorMessage(deleteError, 'Não foi possível excluir o negócio.'));
    } finally {
      setDeleting(false);
    }
  };

  if (leftovers) {
    return (
      <Modal open onClose={onClose} title={tx('Exclusão concluída')} description={target.name} className="max-w-xl">
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><CheckCircle2 size={20} className="shrink-0" />{tx('Negócio excluído. O usuário continua ativo.')}</div>
          <PurgeLeftovers leftovers={leftovers} />
          <div className="flex justify-end"><Button onClick={onClose}>{tx('Fechar')}</Button></div>
        </div>
      </Modal>
    );
  }

  const totals = preview?.totals ?? {};
  const branches = BRANCHES.map((branch) => ({
    ...branch,
    count: branch.parent ? totals[branch.parent] ?? 0 : 0,
    rows: branch.children.filter(([key]) => totals[key]),
  })).filter((branch) => branch.count || branch.rows.length);

  return (
    <Modal open onClose={deleting ? () => undefined : onClose} title={tx('Excluir negócio')} description={target.name} className="max-w-2xl">
      {loading ? <div className="space-y-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /><div className="h-24 animate-pulse rounded-2xl bg-slate-100" /></div> : null}
      {error ? <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{tx(error)}</div> : null}
      {preview ? (
        <div className="space-y-5">
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} /><div><p className="font-bold text-amber-900">{tx('A exclusão é permanente')}</p><p className="mt-1 text-sm text-amber-800">{tx('O negócio e tudo o que está ligado a ele são apagados. O usuário responsável continua ativo e pode criar o negócio de novo.')}</p></div></div>

          <section>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{tx('O que será apagado')}</p>
            <ul className="mt-3 space-y-1">
              <li>
                <Branch title={`${preview.business.name} · /businesses/${preview.business.slug}`}>
                  <Row label={tx('Responsável (continua ativo)')} note={preview.business.owner} />
                  {totals.businessMember ? <Row label={tx('Membros de negócios')} count={totals.businessMember} /> : null}
                  {totals.businessRating ? <Row label={tx('Avaliações de negócios')} count={totals.businessRating} /> : null}
                  {totals.businessFavorite ? <Row label={tx('Favoritos em negócios')} count={totals.businessFavorite} /> : null}
                  {totals.businessSlugRedirect ? <Row label={tx('Endereços antigos de negócios')} count={totals.businessSlugRedirect} /> : null}
                  <Row label={tx('Imagens (negócio e conteúdo ligado)')} count={preview.imageCount} />
                </Branch>
              </li>
              {branches.map((branch) => (
                <li key={branch.id}>
                  <Branch title={tx(branch.title)} count={branch.count}>
                    {branch.id === 'ads' && preview.adAccount ? <Row label={preview.adAccount.name} note={`${preview.adAccount.members} ${tx('membro(s) perdem o acesso a esta conta')}`} /> : null}
                    {branch.rows.map(([key, label]) => <Row key={key} label={tx(label)} count={totals[key]} />)}
                  </Branch>
                </li>
              ))}
            </ul>
          </section>

          <PaymentsPanel
            payments={preview.paidPayments}
            openCheckouts={preview.openCheckouts}
            confirmed={paymentsConfirmed}
            onConfirm={setPaymentsConfirmed}
            blockedMessage={tx('pagamento(s) de produção ou de origem não confirmada: a exclusão deste negócio está bloqueada.')}
          />

          <AckCheckbox checked={acknowledged} onChange={setAcknowledged} title={tx('Estou ciente de que a exclusão é permanente')} description={tx('Revisei tudo o que será apagado junto com o negócio.')} />
          <label className="block"><span className="text-sm font-bold text-slate-700">{tx('Digite')} <code className="rounded bg-slate-100 px-1.5 py-0.5">{preview.business.slug}</code> {tx('para confirmar')}</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" /></label>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={onClose} disabled={deleting}>{tx('Cancelar')}</Button><Button className="!bg-red-600 hover:!bg-red-700" onClick={() => void submit()} disabled={!canDelete} loading={deleting}>{tx('Excluir negócio')}</Button></div>
        </div>
      ) : null}
    </Modal>
  );
}
