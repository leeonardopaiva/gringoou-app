'use client';

import React, { startTransition, useEffect, useState } from 'react';
import { Download, Inbox, MailWarning, Search, Users } from 'lucide-react';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { Pagination } from '../ui/Pagination';
import { Skeleton } from '../ui/Skeleton';
import { useToast } from '../feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { sanitizeUserMessage } from '@/lib/user-error';
import {
  FORM_KEYS,
  FORM_KEY_LABEL,
  NOTIFY_STATUS_LABEL,
  SUBMISSION_NOTE_MAX,
  SUBMISSION_STATUS_LABEL,
  isFormKey,
  type NotifyStatus,
  type SubmissionStatus,
} from '@/lib/form-submission-shared';

type SubmissionRow = {
  id: string;
  formKey: string;
  source: string | null;
  email: string | null;
  name: string | null;
  preview: string;
  status: SubmissionStatus;
  notifyStatus: NotifyStatus;
  createdAt: string;
};

type SubmissionDetail = {
  id: string;
  formKey: string;
  source: string | null;
  email: string | null;
  payload: Record<string, unknown> | null;
  locale: string | null;
  consentText: string | null;
  consentVersion: string | null;
  consentAt: string | null;
  userAgent: string | null;
  referrer: string | null;
  utm: Record<string, string> | null;
  status: SubmissionStatus;
  notifyStatus: NotifyStatus;
  notifyError: string | null;
  notifiedAt: string | null;
  handledAt: string | null;
  handledByName: string | null;
  note: string | null;
  waitlistEntryId: string | null;
  createdAt: string;
};

const PAGE_SIZE = 20;

const STATUS_TONE: Record<SubmissionStatus, BadgeTone> = { NEW: 'primary', IN_PROGRESS: 'destaque', HANDLED: 'success', SPAM: 'neutro' };
const NOTIFY_TONE: Record<NotifyStatus, BadgeTone> = { PENDING: 'neutro', SENT: 'success', FAILED: 'erro', SKIPPED: 'neutro' };

const SOURCE_LABEL: Record<string, string> = { community: 'Comunidade', business: 'Empresas', contact_page: 'Página de contato' };

const PAYLOAD_LABEL: Record<string, string> = { name: 'Nome', country: 'País', message: 'Mensagem', company: 'Empresa ou marca', whatsapp: 'WhatsApp', profile: 'Perfil', segment: 'Segmento' };

const formatDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const selectClass = 'rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm';
const dateClass = 'rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm';

/**
 * Caixa de entrada dos formulários públicos. Mostra tudo que visitantes enviaram (lista de espera, Fale conosco),
 * com filtros e tratamento (em andamento, tratada, spam, nota, reenvio do aviso). Todo texto vindo do visitante é
 * renderizado como texto puro (React escapa); nada aqui usa HTML bruto.
 */
export const FormSubmissionsSection: React.FC<{ onOpenWaitlist?: (email: string) => void }> = ({ onOpenWaitlist }) => {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [rows, setRows] = useState<SubmissionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [newCount, setNewCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [notifyFailed, setNotifyFailed] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const filterParams = () => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    if (form) params.set('form', form);
    if (source) params.set('source', source);
    if (status) params.set('status', status);
    if (notifyFailed) params.set('notifyFailed', '1');
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  };

  const load = async (targetPage = page) => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const params = filterParams();
      params.set('page', String(targetPage));
      const response = await fetch(`/api/admin/form-submissions?${params.toString()}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Erro ao carregar as entradas.'));
      startTransition(() => {
        setRows(payload.submissions ?? []);
        setTotal(payload.total ?? 0);
        setNewCount(payload.newCount ?? 0);
        setFailedCount(payload.failedCount ?? 0);
      });
    } catch (error) {
      console.error('Failed to load form submissions:', error);
      setRows([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, form, source, status, notifyFailed, from, to]);

  const changeFilter = (setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setter(event.target.value);
    setPage(1);
  };

  const openDetail = async (id: string) => {
    try {
      const response = await fetch(`/api/admin/form-submissions/${id}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Erro ao carregar a entrada.'));
      setDetail(payload.submission);
      setNote(payload.submission.note ?? '');
    } catch (error) {
      console.error('Failed to load form submission:', error);
      showToast(tx('Não foi possível carregar a entrada.'), 'error');
    }
  };

  const act = async (request: () => Promise<Response>, fallback: string, done: string) => {
    if (!detail || busy) return;
    setBusy(true);
    try {
      const response = await request();
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, fallback), 'error');
        return;
      }
      showToast(done, 'success');
      window.dispatchEvent(new Event('form-submissions-changed'));
      await openDetail(detail.id);
      void load();
    } catch {
      showToast(tx(fallback), 'error');
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: { status?: SubmissionStatus; note?: string }, done: string) =>
    act(
      () => fetch(`/api/admin/form-submissions/${detail?.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      'Não foi possível salvar.',
      done,
    );

  const resend = () =>
    act(() => fetch(`/api/admin/form-submissions/${detail?.id}/resend`, { method: 'POST' }), 'Não foi possível reenviar a notificação.', tx('Notificação reenviada.'));

  const sourceLabel = (value: string | null) => (value ? tx(SOURCE_LABEL[value] ?? value) : tx('Origem não registrada'));
  const formLabel = (value: string) => (isFormKey(value) ? tx(FORM_KEY_LABEL[value]) : value);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(search || form || source || status || notifyFailed || from || to);

  const exportHref = `/api/admin/form-submissions/export?${filterParams().toString()}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <Badge tone={newCount > 0 ? 'primary' : 'neutro'}>{`${newCount} ${newCount === 1 ? tx('nova') : tx('novas')}`}</Badge>
        {failedCount > 0 ? (
          <Badge tone="erro">
            <MailWarning size={12} aria-hidden /> {`${failedCount} ${tx('com falha na notificação')}`}
          </Badge>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <input
            type="text"
            value={search}
            onChange={changeFilter(setSearch)}
            aria-label={tx('Buscar por e-mail')}
            placeholder={tx('Buscar por e-mail...')}
            className="w-full rounded-2xl border border-slate-100 bg-surface py-2.5 pl-10 pr-4 text-sm shadow-sm focus:border-brand-300 focus:outline-none"
          />
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} aria-hidden />
        </div>
        <select aria-label={tx('Formulário')} value={form} onChange={changeFilter(setForm)} className={selectClass}>
          <option value="">{tx('Todos os formulários')}</option>
          {FORM_KEYS.map((key) => <option key={key} value={key}>{tx(FORM_KEY_LABEL[key])}</option>)}
        </select>
        <select aria-label={tx('Origem')} value={source} onChange={changeFilter(setSource)} className={selectClass}>
          <option value="">{tx('Todas as origens')}</option>
          <option value="community">{tx('Comunidade')}</option>
          <option value="business">{tx('Empresas')}</option>
          <option value="contact_page">{tx('Página de contato')}</option>
          <option value="__none__">{tx('Origem não registrada')}</option>
        </select>
        <select aria-label={tx('Status')} value={status} onChange={changeFilter(setStatus)} className={selectClass}>
          <option value="">{tx('Todos os status')}</option>
          {(Object.keys(SUBMISSION_STATUS_LABEL) as SubmissionStatus[]).map((key) => <option key={key} value={key}>{tx(SUBMISSION_STATUS_LABEL[key])}</option>)}
        </select>
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm text-slate-700">
          <input type="checkbox" checked={notifyFailed} onChange={(event) => { setNotifyFailed(event.target.checked); setPage(1); }} />
          {tx('Só com falha na notificação')}
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          {tx('De')}
          <input type="date" value={from} onChange={changeFilter(setFrom)} className={`${dateClass} min-w-0 flex-1`} />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          {tx('Até')}
          <input type="date" value={to} onChange={changeFilter(setTo)} className={`${dateClass} min-w-0 flex-1`} />
        </label>
        <a
          href={exportHref}
          download
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 sm:col-span-2 lg:col-span-1"
        >
          <Download size={15} aria-hidden /> {tx('Exportar CSV')}
        </a>
      </div>

      <p className="text-xs font-semibold text-slate-500" aria-live="polite">
        {total} {total === 1 ? tx('registro') : tx('registros')}
        {hasFilters ? ` ${tx('com os filtros atuais')}` : ''}
      </p>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : loadFailed ? (
        <EmptyState icon={<MailWarning size={28} />} title={tx('Não foi possível carregar as entradas')} description={tx('Tente novamente em instantes.')} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Inbox size={28} />} title={tx('Nenhuma entrada encontrada')} description={tx('Quando alguém enviar um formulário do site, ele aparece aqui.')} />
      ) : (
        <div className="overflow-x-auto rounded-card bg-surface shadow-sm">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                <th className="px-4 py-3">{tx('Data')}</th>
                <th className="px-4 py-3">{tx('Formulário')}</th>
                <th className="px-4 py-3">{tx('Origem')}</th>
                <th className="px-4 py-3">{tx('Contato')}</th>
                <th className="px-4 py-3">{tx('Status')}</th>
                <th className="px-4 py-3">{tx('Notificação')}</th>
                <th className="px-4 py-3">{tx('Ações')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-50 last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateTime(row.createdAt)}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{formLabel(row.formKey)}</td>
                  <td className="px-4 py-3 text-slate-500">{sourceLabel(row.source)}</td>
                  <td className="max-w-[260px] px-4 py-3">
                    <p className="truncate font-semibold text-slate-800">{row.name ?? '—'}</p>
                    <p className="truncate text-xs text-slate-500">{row.email ?? '—'}</p>
                    {row.preview ? <p className="truncate text-xs text-slate-400">{row.preview}</p> : null}
                  </td>
                  <td className="px-4 py-3"><Badge tone={STATUS_TONE[row.status]}>{tx(SUBMISSION_STATUS_LABEL[row.status])}</Badge></td>
                  <td className="px-4 py-3"><Badge tone={NOTIFY_TONE[row.notifyStatus]}>{tx(NOTIFY_STATUS_LABEL[row.notifyStatus])}</Badge></td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => void openDetail(row.id)} className="rounded-full px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50">
                      {tx('Abrir')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex justify-center">
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      ) : null}

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? formLabel(detail.formKey) : tx('Entrada')}
        description={detail ? formatDateTime(detail.createdAt) : undefined}
        footer={<Button variant="ghost" onClick={() => setDetail(null)}>{tx('Fechar')}</Button>}
      >
        {detail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[detail.status]}>{tx(SUBMISSION_STATUS_LABEL[detail.status])}</Badge>
              <Badge tone={NOTIFY_TONE[detail.notifyStatus]}>{`${tx('Notificação')}: ${tx(NOTIFY_STATUS_LABEL[detail.notifyStatus])}`}</Badge>
            </div>

            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <Field label={tx('Origem')} value={sourceLabel(detail.source)} />
              <Field label={tx('E-mail')} value={detail.email} />
              {Object.entries(detail.payload ?? {}).map(([key, value]) => (
                <Field key={key} label={tx(PAYLOAD_LABEL[key] ?? key)} value={value === null || value === undefined ? null : String(value)} wide={key === 'message'} />
              ))}
              <Field label={tx('Idioma')} value={detail.locale} />
              <Field label={tx('Página de origem')} value={detail.referrer} />
              <Field label={tx('Campanha')} value={detail.utm ? Object.entries(detail.utm).map(([key, value]) => `${key}=${value}`).join(' · ') : null} />
              <Field label={tx('Navegador')} value={detail.userAgent} wide />
              <Field label={tx('Aceite')} value={detail.consentVersion ? `${detail.consentVersion} · ${formatDateTime(detail.consentAt)}` : null} />
              <Field label={tx('Tratada por')} value={detail.handledByName ? `${detail.handledByName} · ${formatDateTime(detail.handledAt)}` : null} />
              {detail.notifyStatus === 'FAILED' ? <Field label={tx('Erro da notificação')} value={detail.notifyError} wide /> : null}
            </dl>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="neutral" disabled={busy || detail.status === 'IN_PROGRESS'} onClick={() => void patch({ status: 'IN_PROGRESS' }, tx('Marcada como em andamento.'))}>{tx('Em andamento')}</Button>
              <Button size="sm" variant="neutral" disabled={busy || detail.status === 'HANDLED'} onClick={() => void patch({ status: 'HANDLED' }, tx('Marcada como tratada.'))}>{tx('Tratada')}</Button>
              <Button size="sm" variant="neutral" disabled={busy || detail.status === 'SPAM'} onClick={() => void patch({ status: 'SPAM' }, tx('Marcada como spam.'))}>{tx('Spam')}</Button>
              <Button size="sm" variant="neutral" disabled={busy || detail.status === 'NEW'} onClick={() => void patch({ status: 'NEW' }, tx('Voltou para nova.'))}>{tx('Voltar para nova')}</Button>
              {detail.formKey === 'contact' ? (
                <Button size="sm" variant="neutral" disabled={busy} onClick={() => void resend()}>{tx('Reenviar notificação')}</Button>
              ) : null}
              {detail.waitlistEntryId && detail.email && onOpenWaitlist ? (
                <Button size="sm" variant="neutral" iconLeft={<Users size={14} aria-hidden />} onClick={() => { const email = detail.email as string; setDetail(null); onOpenWaitlist(email); }}>
                  {tx('Abrir na lista de espera')}
                </Button>
              ) : null}
            </div>

            <div>
              <label htmlFor="form-submission-note" className="mb-1 block text-xs font-bold text-slate-600">{tx('Nota interna')}</label>
              <textarea
                id="form-submission-note"
                value={note}
                maxLength={SUBMISSION_NOTE_MAX}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                className="w-full rounded-2xl border border-slate-200 bg-surface px-3 py-2 text-sm focus:border-brand-300 focus:outline-none"
              />
              <div className="mt-2 flex justify-center">
                <Button size="sm" disabled={busy || note === (detail.note ?? '')} onClick={() => void patch({ note }, tx('Nota salva.'))}>{tx('Salvar nota')}</Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string | null | undefined; wide?: boolean }> = ({ label, value, wide }) => (
  <div className={wide ? 'sm:col-span-2' : undefined}>
    <dt className="text-xs text-slate-400">{label}</dt>
    <dd className="whitespace-pre-wrap break-words font-semibold text-slate-800">{value || '—'}</dd>
  </div>
);

export default FormSubmissionsSection;
