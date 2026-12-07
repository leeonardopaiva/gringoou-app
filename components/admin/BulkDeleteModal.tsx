'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, XCircle } from 'lucide-react';
import { Button, Modal, Textarea } from '@/components/ui';
import { useToast } from '@/components/feedback/ToastProvider';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { PurgeLeftovers, hasLeftovers } from '@/components/admin/PurgeLeftovers';
import { AckCheckbox } from '@/components/admin/AckCheckbox';
import { PaymentsPanel, type PurgePreview } from '@/components/admin/UserPurgeSummary';

export type BulkEntity = 'event' | 'news' | 'banner' | 'suggestion' | 'business' | 'post' | 'comment';

type Item = {
  id: string;
  label: string;
  totals: Record<string, number>;
  imageCount: number;
  paidPayments: PurgePreview['paidPayments'];
  openCheckouts: number;
  manifest?: Record<string, string[]>;
};
type Result = { id: string; ok: boolean; label: string | null; error?: string; images?: { deleted: number; leftover: string[] } };

const CONFIRM = 'EXCLUIR';

const ENTITY_TEXT: Record<BulkEntity, { title: string; plural: string; root: string[] }> = {
  event: { title: 'Excluir eventos', plural: 'eventos', root: ['event'] },
  news: { title: 'Excluir notícias', plural: 'notícias', root: ['newsArticle'] },
  banner: { title: 'Excluir banners', plural: 'banners', root: ['banner'] },
  suggestion: { title: 'Excluir sugestões', plural: 'sugestões', root: ['suggestion'] },
  business: { title: 'Excluir negócios', plural: 'negócios', root: ['business'] },
  post: { title: 'Excluir posts', plural: 'posts', root: ['communityPost'] },
  comment: { title: 'Excluir comentários', plural: 'comentários', root: [] },
};

const LABELS: Record<string, string> = {
  eventFavorite: 'Favoritos em eventos', eventRating: 'Avaliações de eventos',
  newsComment: 'Comentários em notícias', newsCommentReport: 'Denúncias de comentários', newsArticleLike: 'Curtidas em notícias',
  adImpression: 'Impressões de anúncios', adCharge: 'Cobranças de anúncios', bannerRegistration: 'Cadastros em banners',
  adPayment: 'Pagamentos de anúncios', adCouponRedemption: 'Usos de cupom', analyticsEvent: 'Eventos de análise',
  businessMember: 'Membros', businessRating: 'Avaliações', businessFavorite: 'Favoritos', businessSlugRedirect: 'Endereços antigos',
  event: 'Eventos', job: 'Vagas', jobComment: 'Comentários em vagas', communityPost: 'Posts', postComment: 'Comentários em posts',
  postReaction: 'Reações', postReport: 'Denúncias de posts', communityPostPreference: 'Posts salvos ou ocultos',
  marketplaceConversation: 'Conversas', marketplaceMessage: 'Mensagens', conversationState: 'Preferências de conversas',
  adAccount: 'Conta Ads', banner: 'Banners e campanhas', adAccountUser: 'Vínculos com contas Ads', adNotification: 'Avisos de anúncios',
};

type Props = { entity: BulkEntity; ids: string[]; onClose: () => void; onDone: (deletedIds: string[]) => void | Promise<void> };

/** Exclusão em lote: prévia por item, confirmação única e resultado de cada item (um erro não desfaz os que já saíram). */
export default function BulkDeleteModal({ entity, ids, onClose, onDone }: Props) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const text = ENTITY_TEXT[entity];
  const [items, setItems] = useState<Item[] | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [paymentsConfirmed, setPaymentsConfirmed] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [results, setResults] = useState<Result[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/admin/bulk-delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ entity, ids, dryRun: true }),
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível analisar a exclusão.'));
        setItems(payload.items);
        setMissing(payload.missing ?? []);
        setLoading(false);
      })
      .catch((loadError) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
        setError(getUserErrorMessage(loadError, 'Não foi possível analisar a exclusão.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [entity, ids]);

  const payments = useMemo(() => (items ?? []).flatMap((item) => item.paidPayments), [items]);
  const openCheckouts = useMemo(() => (items ?? []).reduce((sum, item) => sum + item.openCheckouts, 0), [items]);
  const canDelete = Boolean(items?.length && !loading && acknowledged && confirmation === CONFIRM && (!payments.length || paymentsConfirmed));

  const submit = async () => {
    if (!items || !canDelete || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const expected = entity === 'business' ? Object.fromEntries(items.map((item) => [item.id, item.manifest ?? {}])) : undefined;
      const response = await fetch('/api/admin/bulk-delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity, ids: items.map((item) => item.id), dryRun: false, confirmation, confirmTestPayments: paymentsConfirmed, expected, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível excluir.'));
      const done: Result[] = payload.results;
      const labelOf = new Map(items.map((item) => [item.id, item.label]));
      setResults(done.map((item) => ({ ...item, label: item.label && item.label !== item.id ? item.label : labelOf.get(item.id) ?? item.label })));
      await onDone(done.filter((item) => item.ok).map((item) => item.id));
      showToast(`${done.filter((item) => item.ok).length} ${tx('excluído(s)')}`, 'success');
    } catch (deleteError) {
      setError(getUserErrorMessage(deleteError, 'Não foi possível excluir.'));
    } finally {
      setDeleting(false);
    }
  };

  if (results) {
    const okCount = results.filter((item) => item.ok).length;
    const failed = results.filter((item) => !item.ok);
    const leftover = { images: results.flatMap((item) => item.images?.leftover ?? []) };
    return (
      <Modal open onClose={onClose} title={tx('Exclusão concluída')} description={`${okCount} ${tx('de')} ${results.length}`} className="max-w-xl">
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><CheckCircle2 size={20} className="shrink-0" />{okCount} {tx(text.plural)} {tx('excluído(s)')}</div>
          {failed.length ? (
            <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-red-800"><XCircle size={16} />{failed.length} {tx('não puderam ser excluídos (nada foi apagado deles)')}</p>
              <ul className="space-y-1 text-xs text-red-800">{failed.map((item) => <li key={item.id}><strong>{item.label ?? item.id}</strong> · {tx(item.error ?? 'Erro')}</li>)}</ul>
            </div>
          ) : null}
          {hasLeftovers(leftover) ? <PurgeLeftovers leftovers={leftover} /> : null}
          <div className="flex justify-end"><Button onClick={onClose}>{tx('Fechar')}</Button></div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={deleting ? () => undefined : onClose} title={tx(text.title)} description={`${ids.length} ${tx('selecionado(s)')}`} className="max-w-2xl">
      {loading ? <div className="space-y-3"><div className="h-20 animate-pulse rounded-2xl bg-slate-100" /><div className="h-20 animate-pulse rounded-2xl bg-slate-100" /></div> : null}
      {error ? <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{tx(error)}</div> : null}
      {items ? (
        <div className="space-y-5">
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} /><div><p className="font-bold text-amber-900">{tx('A exclusão é permanente')}</p><p className="mt-1 text-sm text-amber-800">{tx('Cada item é apagado separadamente: se algum não puder ser apagado, os outros continuam e o motivo aparece no resultado.')}</p></div></div>
          {missing.length ? <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{missing.length} {tx('item(ns) não existe(m) mais e será(ão) ignorado(s).')}</p> : null}

          <section>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{tx('O que será apagado')}</p>
            <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto pr-1">
              {items.map((item) => {
                const children = Object.entries(item.totals).filter(([key]) => !text.root.includes(key) && LABELS[key]);
                return (
                  <li key={item.id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                        <ChevronRight size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
                        <strong className="min-w-0 truncate text-sm text-slate-900">{item.label}</strong>
                        {children.length ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">{children.reduce((sum, [, count]) => sum + count, 0)}</span> : null}
                      </summary>
                      <ul className="ml-[11px] space-y-0.5 border-l border-slate-200 pl-4">
                        {children.map(([key, count]) => (
                          <li key={key} className="relative flex items-center gap-2 py-1 text-sm text-slate-600 before:absolute before:-left-4 before:top-3 before:h-px before:w-3 before:bg-slate-200"><span>{tx(LABELS[key])}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">{count}</span></li>
                        ))}
                        {item.imageCount ? <li className="relative py-1 text-sm text-slate-600 before:absolute before:-left-4 before:top-3 before:h-px before:w-3 before:bg-slate-200">{tx('Imagens')} · {item.imageCount}</li> : null}
                        {!children.length && !item.imageCount ? <li className="py-1 text-xs text-slate-400">{tx('Sem itens dependentes.')}</li> : null}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>

          <PaymentsPanel payments={payments} openCheckouts={openCheckouts} confirmed={paymentsConfirmed} onConfirm={setPaymentsConfirmed} blockedMessage={tx('pagamento(s) bloqueado(s).')} />

          <AckCheckbox checked={acknowledged} onChange={setAcknowledged} title={tx('Estou ciente de que a exclusão é permanente')} description={tx('Revisei a lista acima.')} />
          <label className="block"><span className="text-sm font-bold text-slate-700">{tx('Digite')} <code className="rounded bg-slate-100 px-1.5 py-0.5">{CONFIRM}</code> {tx('para confirmar')}</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" /></label>
          <label className="block"><span className="text-sm font-bold text-slate-700">{tx('Motivo (opcional, fica no registro da equipe)')}</span><Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} rows={2} className="mt-2 min-h-0" /></label>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={onClose} disabled={deleting}>{tx('Cancelar')}</Button><Button className="!bg-red-600 hover:!bg-red-700" onClick={() => void submit()} disabled={!canDelete} loading={deleting}>{tx('Excluir')} {items.length}</Button></div>
        </div>
      ) : null}
    </Modal>
  );
}
