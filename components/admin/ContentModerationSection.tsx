'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ban, EyeOff, RefreshCcw, RotateCcw, Search, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { Avatar, Button, Modal, Skeleton, Textarea } from '@/components/ui';
import { TableCheckbox } from '@/components/admin/AckCheckbox';
import BulkSelectBar from '@/components/admin/BulkSelectBar';
import BulkDeleteModal from '@/components/admin/BulkDeleteModal';
import { useToast } from '@/components/feedback/ToastProvider';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { BULK_DELETE_MAX } from '@/lib/admin-bulk-limits';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';

type Kind = 'posts' | 'comments';
type Author = { id: string; name: string | null; username: string | null; image: string | null; role: string; suspendedAt: string | null };
type PostItem = {
  id: string; content: string; imageUrl: string | null; status: 'PUBLISHED' | 'PENDING_REVIEW' | 'REMOVED'; createdAt: string; locationLabel: string;
  author: Author; asBusiness: string | null; group: string | null; comments: number; reports: number; reactions: number;
};
type CommentItem = { id: string; content: string; isHidden: boolean; createdAt: string; isReply: boolean; author: Author; post: { id: string; excerpt: string } };
type Item = PostItem | CommentItem;

type Filters = { q: string; author: string; authorId: string; status: string; days: string; reported: boolean };
const EMPTY: Filters = { q: '', author: '', authorId: '', status: '', days: '', reported: false };

const PERIODS = [['', 'Todo o período'], ['1', 'Últimas 24 horas'], ['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias']] as const;
const personName = (person: Author) => person.name || person.username || 'Membro';
const formatDate = (value: string) => new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type Pending =
  | { type: 'delete'; kind: Kind; item: Item }
  | { type: 'block'; author: Author };

const field = 'h-10 rounded-xl border border-slate-200 bg-surface px-3 text-sm text-slate-700 outline-none focus:border-[#2B5DF5]';

/** Posts e comentários da comunidade: filtrar, apagar (reversível), excluir de vez e bloquear o autor. Admin e moderadores. */
export default function ContentModerationSection({ canDelete = true }: { canDelete?: boolean } = {}) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [kind, setKind] = useState<Kind>('posts');
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [items, setItems] = useState<Item[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [removeContent, setRemoveContent] = useState(true);
  const requestId = useRef(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkReversible, setBulkReversible] = useState<'off' | 'on' | null>(null);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkFailures, setBulkFailures] = useState<Array<{ id: string; error?: string }>>([]);

  const buildUrl = useCallback((cursor?: string) => {
    const params = new URLSearchParams({ kind });
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.author.trim()) params.set('author', filters.author.trim());
    if (filters.authorId) params.set('authorId', filters.authorId);
    if (filters.status) params.set('status', filters.status);
    if (filters.days) params.set('days', filters.days);
    if (filters.reported && kind === 'posts') params.set('reported', '1');
    if (cursor) params.set('cursor', cursor);
    return `/api/admin/content?${params.toString()}`;
  }, [kind, filters]);

  const load = useCallback(async (more = false) => {
    const current = ++requestId.current;
    if (more) setLoadingMore(true); else { setLoading(true); setSelectedIds([]); }
    try {
      const cursor = more ? items[items.length - 1]?.id : undefined;
      const response = await fetch(buildUrl(cursor), { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar o conteúdo.'));
      if (current !== requestId.current) return;
      setItems((previous) => (more ? [...previous, ...payload.items] : payload.items));
      setHasMore(Boolean(payload.hasMore));
    } catch (error) {
      if (current === requestId.current) showToast(getUserErrorMessage(error, 'Não foi possível carregar o conteúdo.'), 'error');
    } finally {
      if (current === requestId.current) { setLoading(false); setLoadingMore(false); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildUrl, showToast]);

  // Recarrega do começo quando muda a aba ou o filtro aplicado.
  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, filters]);

  const apply = () => setFilters(draft);
  const clear = () => { setDraft(EMPTY); setFilters(EMPTY); };
  const switchKind = (next: Kind) => { setKind(next); setDraft((current) => ({ ...current, status: '', reported: false })); setFilters((current) => ({ ...current, status: '', reported: false })); };
  const onlyFromAuthor = (author: Author) => { const next = { ...EMPTY, authorId: author.id, author: personName(author) }; setDraft(next); setFilters(next); };

  const patch = (id: string, change: (item: Item) => Item) => setItems((current) => current.map((item) => (item.id === id ? change(item) : item)));

  const request = async (key: string, run: () => Promise<Response>, fallback: string, done: () => void, success: string) => {
    setBusy(key);
    try {
      const response = await run();
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, fallback));
      done();
      showToast(success, 'success');
      return payload;
    } catch (error) {
      showToast(getUserErrorMessage(error, fallback), 'error');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const toggleVisibility = (item: Item) => {
    const isPost = kind === 'posts';
    const post = item as PostItem;
    const comment = item as CommentItem;
    const hidden = isPost ? post.status === 'REMOVED' : comment.isHidden;
    const action = isPost ? (hidden ? 'restore' : 'remove') : (hidden ? 'unhide' : 'hide');
    void request(`${item.id}:${action}`, () => fetch(`/api/admin/content/${kind}/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }),
      'Não foi possível concluir a ação.',
      () => patch(item.id, (current) => (isPost ? { ...(current as PostItem), status: hidden ? 'PUBLISHED' : 'REMOVED' } : { ...(current as CommentItem), isHidden: !hidden })),
      hidden ? 'Conteúdo restaurado.' : isPost ? 'Post apagado (pode ser restaurado).' : 'Comentário oculto (pode ser restaurado).');
  };

  const confirmDelete = async () => {
    if (pending?.type !== 'delete') return;
    const { item, kind: itemKind } = pending;
    const payload = await request(`${item.id}:delete`, () => fetch(`/api/admin/content/${itemKind}/${item.id}`, { method: 'DELETE' }), 'Não foi possível excluir.',
      () => { setItems((current) => current.filter((entry) => entry.id !== item.id)); setPending(null); }, 'Excluído definitivamente.');
    if (payload?.images?.leftover?.length) showToast('A imagem do post continua no serviço de imagens: apague por lá, se quiser.', 'info');
  };

  /** Apagar/restaurar posts ou ocultar/reexibir comentários em lote (reversível; admin e moderador). */
  const confirmBulkReversible = async () => {
    if (!bulkReversible) return;
    const turnOff = bulkReversible === 'off';
    const action = kind === 'posts' ? (turnOff ? 'remove' : 'restore') : (turnOff ? 'hide' : 'unhide');
    const ids = selectedIds;
    setBusy('bulk');
    try {
      const response = await fetch('/api/admin/content/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ids, action, reason: bulkReason }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível concluir a ação em lote.'));
      const results: Array<{ id: string; ok: boolean; error?: string; status?: string }> = payload.results ?? [];
      const okIds = new Set(results.filter((item) => item.ok).map((item) => item.id));
      const statusById = new Map(results.map((item) => [item.id, item.status]));
      setItems((current) => current.map((item) => {
        if (!okIds.has(item.id)) return item;
        if (kind === 'posts') return { ...(item as PostItem), status: turnOff ? 'REMOVED' : (statusById.get(item.id) === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'PUBLISHED') };
        return { ...(item as CommentItem), isHidden: turnOff };
      }));
      const failed = results.filter((item) => !item.ok);
      setSelectedIds(failed.map((item) => item.id));
      setBulkFailures(failed);
      setBulkReason('');
      setBulkReversible(null);
      showToast(`${okIds.size} ${tx('concluído(s)')}${failed.length ? `, ${failed.length} ${tx('com erro')}` : ''}.`, failed.length ? 'info' : 'success');
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível concluir a ação em lote.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const confirmBlock = async () => {
    if (pending?.type !== 'block') return;
    const { author } = pending;
    const payload = await request(`${author.id}:block`, () => fetch(`/api/admin/users/${author.id}/suspension`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason, removeContent }) }),
      'Não foi possível suspender o acesso.',
      () => {
        const blockedAt = new Date().toISOString();
        setItems((current) => current.map((item) => {
          if (item.author.id !== author.id) return item;
          const next = { ...item, author: { ...item.author, suspendedAt: blockedAt } };
          if (!removeContent) return next;
          return 'status' in next ? { ...next, status: 'REMOVED' as const } : { ...next, isHidden: true };
        }));
        setPending(null);
        setReason('');
      }, 'Acesso suspenso.');
    if (payload?.removed && removeContent) showToast(`${payload.removed.posts} post(s) e ${payload.removed.comments} comentário(s) removidos.`, 'info');
  };

  const unblock = (author: Author) => void request(`${author.id}:unblock`, () => fetch(`/api/admin/users/${author.id}/suspension`, { method: 'DELETE' }), 'Não foi possível reativar o acesso.',
    () => setItems((current) => current.map((item) => (item.author.id === author.id ? { ...item, author: { ...item.author, suspendedAt: null } } : item))), 'Acesso reativado.');

  const statusOptions = kind === 'posts'
    ? [['', 'Todos'], ['PUBLISHED', 'Publicados'], ['PENDING_REVIEW', 'Em revisão'], ['REMOVED', 'Apagados']]
    : [['', 'Todos'], ['VISIBLE', 'Visíveis'], ['HIDDEN', 'Ocultos']];
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(EMPTY);
  const btn = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50';

  return (
    <section className="mx-auto max-w-6xl space-y-5 p-5 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">{tx('Posts e comentários')}</h1>
          <p className="mt-1 text-sm text-slate-500">{tx('Filtre o que os usuários publicaram. Apagar é reversível; excluir é definitivo. Suspender o acesso impede a pessoa de entrar na plataforma.')}</p>
        </div>
        <button type="button" onClick={() => void load(false)} aria-label={tx('Atualizar')} title={tx('Atualizar')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface text-slate-500 hover:bg-slate-50"><RefreshCcw size={16} className={loading ? 'animate-spin' : ''} /></button>
      </div>

      <div role="tablist" className="inline-flex rounded-full border border-slate-200 bg-surface p-1">
        {([['posts', 'Posts'], ['comments', 'Comentários']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => switchKind(id)} className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${kind === id ? 'bg-[#2B5DF5] text-white' : 'text-slate-500 hover:bg-slate-50'}`}>{tx(label)}</button>
        ))}
      </div>

      <form onSubmit={(event) => { event.preventDefault(); apply(); }} className="grid gap-3 rounded-2xl border border-slate-200 bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2"><span className="sr-only">{tx('Buscar no texto')}</span><Search size={15} className="pointer-events-none absolute left-3 top-3 text-slate-400" /><input value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder={tx('Buscar no texto')} className={`${field} w-full pl-9`} /></label>
        <label><span className="sr-only">{tx('Autor')}</span><input value={draft.author} onChange={(event) => setDraft({ ...draft, author: event.target.value, authorId: '' })} placeholder={tx('Autor (nome, @usuário ou e-mail)')} className={`${field} w-full`} /></label>
        <label><span className="sr-only">{tx('Situação')}</span><select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })} className={`${field} w-full`}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}</select></label>
        <label><span className="sr-only">{tx('Período')}</span><select value={draft.days} onChange={(event) => setDraft({ ...draft, days: event.target.value })} className={`${field} w-full`}>{PERIODS.map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}</select></label>
        {kind === 'posts' ? <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={draft.reported} onChange={(event) => setDraft({ ...draft, reported: event.target.checked })} className="h-4 w-4 rounded border-slate-300" />{tx('Só denunciados')}</label> : null}
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
          {hasFilters ? <button type="button" onClick={clear} className={`${btn} text-slate-500 hover:bg-slate-100`}><X size={14} />{tx('Limpar filtros')}</button> : null}
          <Button type="submit" size="sm">{tx('Filtrar')}</Button>
        </div>
      </form>

      {loading ? (
        <div className="space-y-3" role="status" aria-label={tx('Carregando')}><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{tx('Nada encontrado com estes filtros.')}</div>
      ) : (
        <div className="space-y-3">
          <BulkSelectBar
            visibleIds={items.map((item) => item.id)}
            selected={selectedIds}
            onChange={setSelectedIds}
            onDelete={canDelete ? () => setBulkDelete(true) : undefined}
            noun={kind === 'posts' ? tx('posts') : tx('comentários')}
          >
            <Button size="xs" variant="secondary" disabled={selectedIds.length > BULK_DELETE_MAX} onClick={() => { setBulkReason(''); setBulkReversible('off'); }}>{kind === 'posts' ? tx('Apagar') : tx('Ocultar')} {selectedIds.length}</Button>
            <Button size="xs" variant="ghost" disabled={selectedIds.length > BULK_DELETE_MAX} onClick={() => { setBulkReason(''); setBulkReversible('on'); }}>{tx('Restaurar')} {selectedIds.length}</Button>
          </BulkSelectBar>
          {bulkFailures.length ? (
            <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <p className="font-bold">{bulkFailures.length} {tx('item(ns) não foram processados e continuam selecionados:')}</p>
              <ul className="mt-1 list-disc pl-5">{bulkFailures.slice(0, 5).map((failure) => <li key={failure.id}>{failure.error ?? tx('Falha ao processar.')}</li>)}</ul>
              <button type="button" onClick={() => setBulkFailures([])} className="mt-2 font-bold underline underline-offset-4">{tx('Dispensar aviso')}</button>
            </div>
          ) : null}
          {items.map((item) => {
            const post = kind === 'posts' ? item as PostItem : null;
            const comment = kind === 'comments' ? item as CommentItem : null;
            const off = post ? post.status === 'REMOVED' : Boolean(comment?.isHidden);
            const blocked = Boolean(item.author.suspendedAt);
            const canBlock = item.author.role !== 'ADMIN';
            const working = busy?.startsWith(item.id) || busy?.startsWith(item.author.id);
            return (
              <article key={item.id} className={`rounded-2xl border bg-surface p-4 shadow-sm ${off ? 'border-slate-200 opacity-80' : 'border-slate-200'}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <TableCheckbox checked={selectedIds.includes(item.id)} label={`${tx('Selecionar')} ${item.content.slice(0, 40)}`} onChange={(checked) => setSelectedIds((current) => (checked ? [...current, item.id] : current.filter((id) => id !== item.id)))} />
                  <Avatar src={item.author.image} name={personName(item.author)} size="xs" />
                  {item.author.username ? <Link href={`/${item.author.username}`} className="font-semibold text-slate-800 hover:underline">{personName(item.author)}</Link> : <span className="font-semibold text-slate-800">{personName(item.author)}</span>}
                  {item.author.role !== 'USER' ? <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#2B5DF5]">{item.author.role === 'ADMIN' ? tx('Admin') : tx('Moderador')}</span> : null}
                  {blocked ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">{tx('Acesso suspenso')}</span> : null}
                  <span>· {formatDate(item.createdAt)}</span>
                  {post?.asBusiness ? <span>· {tx('como')} {post.asBusiness}</span> : null}
                  {post?.group ? <span>· {tx('grupo')} {post.group}</span> : null}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${off ? 'bg-slate-100 text-slate-500' : post?.status === 'PENDING_REVIEW' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    {post ? (post.status === 'REMOVED' ? tx('Apagado') : post.status === 'PENDING_REVIEW' ? tx('Em revisão') : tx('Publicado')) : off ? tx('Oculto') : tx('Visível')}
                  </span>
                  {post && post.reports > 0 ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">{post.reports} {post.reports === 1 ? tx('denúncia') : tx('denúncias')}</span> : null}
                </div>

                <div className="mt-3 flex gap-3">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-slate-800 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:6] overflow-hidden">{item.content}</p>
                  {post?.imageUrl ? <img src={post.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" loading="lazy" /> : null}
                </div>
                {post ? <p className="mt-2 text-xs text-slate-400">{post.comments} {tx('comentários')} · {post.reactions} {tx('reações')} · {post.locationLabel}</p> : null}
                {comment ? <p className="mt-2 truncate text-xs text-slate-400">{comment.isReply ? tx('Resposta em: ') : tx('Em: ')}“{comment.post.excerpt}”</p> : null}

                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button type="button" disabled={Boolean(working)} onClick={() => toggleVisibility(item)} className={`${btn} ${off ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                    {off ? <><RotateCcw size={14} />{tx('Restaurar')}</> : <><EyeOff size={14} />{post ? tx('Apagar') : tx('Ocultar')}</>}
                  </button>
                  {canDelete ? <button type="button" disabled={Boolean(working)} onClick={() => setPending({ type: 'delete', kind, item })} className={`${btn} bg-red-50 text-red-600 hover:bg-red-100`}><Trash2 size={14} />{tx('Excluir de vez')}</button> : null}
                  {canBlock ? (blocked
                    ? <button type="button" disabled={Boolean(working)} onClick={() => unblock(item.author)} className={`${btn} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}><ShieldCheck size={14} />{tx('Reativar acesso do autor')}</button>
                    : <button type="button" disabled={Boolean(working)} onClick={() => { setReason(''); setRemoveContent(true); setPending({ type: 'block', author: item.author }); }} className={`${btn} bg-red-600 text-white hover:bg-red-700`}><Ban size={14} />{tx('Suspender acesso do autor')}</button>) : null}
                  {filters.authorId !== item.author.id ? <button type="button" onClick={() => onlyFromAuthor(item.author)} className={`${btn} ml-auto text-slate-500 hover:bg-slate-100`}><UserRound size={14} />{tx('Ver só deste autor')}</button> : null}
                </div>
              </article>
            );
          })}
          {hasMore ? <div className="flex justify-center pt-2"><Button variant="ghost" size="sm" loading={loadingMore} onClick={() => void load(true)}>{tx('Carregar mais')}</Button></div> : null}
        </div>
      )}

      {bulkReversible ? (
        <Modal open onClose={() => busy ? undefined : setBulkReversible(null)} title={`${bulkReversible === 'off' ? (kind === 'posts' ? tx('Apagar') : tx('Ocultar')) : tx('Restaurar')} ${selectedIds.length} ${kind === 'posts' ? tx('posts') : tx('comentários')}?`} className="max-w-md">
          <p className="text-sm text-slate-600">{tx('É reversível: dá para restaurar depois, item a item ou em lote. Nada é excluído definitivamente.')}</p>
          <label className="mt-4 block text-sm font-semibold text-slate-700">{tx('Motivo (só para a equipe)')}
            <Textarea value={bulkReason} onChange={(event) => setBulkReason(event.target.value)} maxLength={300} rows={3} />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setBulkReversible(null)} disabled={busy === 'bulk'}>{tx('Cancelar')}</Button>
            <Button size="sm" loading={busy === 'bulk'} onClick={() => void confirmBulkReversible()}>{tx('Confirmar')}</Button>
          </div>
        </Modal>
      ) : null}

      {bulkDelete ? (
        <BulkDeleteModal
          entity={kind === 'posts' ? 'post' : 'comment'}
          ids={selectedIds}
          onClose={() => setBulkDelete(false)}
          onDone={(deletedIds) => {
            setItems((current) => current.filter((item) => !deletedIds.includes(item.id)));
            setSelectedIds((current) => current.filter((id) => !deletedIds.includes(id)));
            setBulkDelete(false);
          }}
        />
      ) : null}

      {pending?.type === 'delete' ? (
        <Modal open onClose={() => busy ? undefined : setPending(null)} title={tx('Excluir definitivamente?')} className="max-w-md">
          <p className="text-sm text-slate-600">{pending.kind === 'posts' ? tx('O post, os comentários, as reações e a imagem dele serão apagados e não poderão ser recuperados. Se só quer tirar do ar, use Apagar.') : tx('O comentário e as respostas dele serão apagados e não poderão ser recuperados. Se só quer esconder, use Ocultar.')}</p>
          <blockquote className="mt-3 line-clamp-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{pending.item.content}</blockquote>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPending(null)} disabled={Boolean(busy)}>{tx('Cancelar')}</Button>
            <Button variant="destructive" size="sm" loading={Boolean(busy)} onClick={() => void confirmDelete()}>{tx('Excluir de vez')}</Button>
          </div>
        </Modal>
      ) : null}

      {pending?.type === 'block' ? (
        <Modal open onClose={() => busy ? undefined : setPending(null)} title={`${tx('Suspender o acesso de')} ${personName(pending.author)}?`} className="max-w-md">
          <p className="text-sm text-slate-600">{tx('A pessoa será desconectada e não conseguirá entrar enquanto o acesso estiver suspenso. Ela deixa de aparecer na busca e no perfil público. Negócios, eventos, anúncios e demais conteúdos não são alterados. Você pode reativar o acesso depois.')}</p>
          <label className="mt-4 block text-sm font-semibold text-slate-700">{tx('Motivo (só para a equipe)')}
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 bg-surface p-3 text-sm font-normal outline-none focus:border-[#2B5DF5]" />
          </label>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-600"><input type="checkbox" checked={removeContent} onChange={(event) => setRemoveContent(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300" />{tx('Apagar também todos os posts e ocultar todos os comentários deste usuário (reversível)')}</label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPending(null)} disabled={Boolean(busy)}>{tx('Cancelar')}</Button>
            <Button variant="destructive" size="sm" loading={Boolean(busy)} onClick={() => void confirmBlock()}>{tx('Suspender acesso')}</Button>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
