'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUp, Check, ExternalLink, LoaderCircle, MapPin, Mic, Plus, Share2, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
import { CloseButton } from '@/components/ui/CloseButton';
import { buildSearchPath } from '@/lib/search-navigation';
import { useVoiceRecognition } from '@/hooks/useVoiceRecognition';
import { getUserErrorMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type AssistantReference = { id: string; label: string; href: string; type: string };
type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  references?: AssistantReference[];
  suggestions?: string[];
  error?: boolean;
  /** O Gringo ainda está escrevendo esta resposta (texto chegando em tempo real). */
  streaming?: boolean;
};

type SearchPayload = {
  businesses?: Array<{ id: string; slug: string; name: string; category: string; description?: string | null; locationLabel: string; ratingAverage?: number; ratingCount?: number }>;
  events?: Array<{ id: string; slug: string; title: string; description: string; locationLabel: string; startsAt: string; endsAt?: string | null }>;
  posts?: Array<{ id: string; content: string; locationLabel: string; author: { name?: string | null } }>;
  groups?: Array<{ id: string; slug: string; name: string; description?: string | null; category?: string | null; countryCode: string; region?: { label: string } | null }>;
  jobs?: Array<{ id: string; title: string; company: string; employmentType: string; salary?: string | null; locationLabel: string }>;
  housing?: Array<{ id: string; title: string; description: string; propertyType: string; price: string; locationLabel: string }>;
  people?: Array<{ id: string; name?: string | null; username?: string | null; locationLabel?: string | null; interests: string[] }>;
};

/** Atalhos da tela inicial: o texto mostrado é curto; a pergunta enviada ao Gringo é a completa. */
const quickChips = [
  { label: 'Restaurantes', question: 'Restaurantes brasileiros perto de mim' },
  { label: 'Profissionais', question: 'Profissionais recomendados pela comunidade' },
  { label: 'Eventos', question: 'Eventos para este fim de semana' },
  { label: 'Vagas', question: 'Vagas de emprego publicadas essa semana' },
];

/** Estrela de quatro pontas da marca do Gringo. */
const GringoStar = ({ size, className }: { size: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 1.5c.7 6.2 4.3 9.8 10.5 10.5-6.2.7-9.8 4.3-10.5 10.5C11.3 16.3 7.7 12.7 1.5 12 7.7 11.3 11.3 7.7 12 1.5Z" />
  </svg>
);

const loadingSteps = [
  'Entendendo sua pergunta',
  'Buscando em negócios, eventos e publicações',
  'Cruzando recomendações da comunidade',
  'Organizando a resposta',
];

const looksLikeFollowUp = (query: string) =>
  query.length < 150 && /^(mostre|quais|qual|onde|como|compare|detalhe|pode|conte|o que|e |e as|e os|existem|tem |há |perto|mais |outras|outros|dessas|desses)/i.test(query.trim());

const buildContext = (results: SearchPayload) => [
  ...(results.businesses || []).slice(0, 5).map((item) => ({ id: `business:${item.id}`, type: 'business', title: item.name, description: `${item.description || item.category}${item.ratingCount ? ` · avaliação ${item.ratingAverage?.toFixed(1)}/5 (${item.ratingCount})` : ''}`, location: item.locationLabel, href: `/businesses/${item.slug}` })),
  ...(results.events || []).slice(0, 5).map((item) => ({ id: `event:${item.id}`, type: 'event', title: item.title, description: `${item.description} · início ${item.startsAt}${item.endsAt ? ` · fim ${item.endsAt}` : ''}`, location: item.locationLabel, href: `/events/${item.slug}` })),
  ...(results.jobs || []).slice(0, 4).map((item) => ({ id: `job:${item.id}`, type: 'job', title: item.title, description: `${item.company} · ${item.employmentType}${item.salary ? ` · ${item.salary}` : ''}`, location: item.locationLabel, href: `/jobs/${item.id}` })),
  ...(results.groups || []).slice(0, 4).map((item) => ({ id: `group:${item.id}`, type: 'group', title: item.name, description: item.description || item.category || 'Grupo da comunidade', location: item.region?.label || item.countryCode, href: `/groups/${item.slug}` })),
  ...(results.posts || []).slice(0, 4).map((item) => ({ id: `post:${item.id}`, type: 'post', title: item.author.name || 'Publicação da comunidade', description: item.content, location: item.locationLabel, href: `/community?post=${item.id}` })),
  ...(results.housing || []).slice(0, 4).map((item) => ({ id: `housing:${item.id}`, type: 'housing', title: item.title, description: `${item.propertyType} · ${item.price} · ${item.description}`, location: item.locationLabel, href: `/housing/${item.id}` })),
  ...(results.people || []).slice(0, 4).map((item) => ({ id: `person:${item.id}`, type: 'person', title: item.name || `@${item.username || 'perfil'}`, description: `@${item.username || 'perfil'}${item.interests.length ? ` · interesses: ${item.interests.join(', ')}` : ''}`, location: item.locationLabel || '', href: item.username ? `/${item.username}` : '/community' })),
].slice(0, 30).map((item) => ({
  ...item,
  id: item.id.slice(0, 100),
  title: item.title.slice(0, 160),
  description: item.description.slice(0, 320),
  location: item.location.slice(0, 120),
  href: item.href.slice(0, 300),
}));

type CommunityAssistantModalProps = {
  open: boolean;
  initialQuery?: string;
  autoSubmitRequest?: { id: string; query: string } | null;
  regionLabel: string;
  onClose: () => void;
};

export default function CommunityAssistantModal({ open, initialQuery = '', autoSubmitRequest, regionLabel, onClose }: CommunityAssistantModalProps) {
  const { tx, language } = useLanguage();
  const router = useRouter();
  const [draft, setDraft] = useState(initialQuery);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastSearchPath, setLastSearchPath] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [loadingStepIndex, setLoadingStepIndex] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState<AssistantReference[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const handledAutoSubmitRef = useRef<string | null>(null);
  const { supported: voiceSupported, listening: voiceListening, toggle: toggleVoice } = useVoiceRecognition({
    onResult: (transcript) => void ask(transcript),
    onError: (message) => setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', text: message, error: true }]),
  });

  useEffect(() => {
    if (!open) return;
    setDraft(initialQuery);
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [initialQuery, open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [loading, messages]);

  useEffect(() => {
    if (!loading) {
      setLoadingStepIndex(0);
      return;
    }

    const intervalId = window.setInterval(() => {
      setLoadingStepIndex((current) => (current + 1) % loadingSteps.length);
    }, 1200);

    return () => window.clearInterval(intervalId);
  }, [loading]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose, open]);

  const ask = async (question: string, options?: { resetConversation?: boolean }) => {
    const query = question.trim();
    if (!query || loading) return;
    const resetConversation = Boolean(options?.resetConversation);
    const previousUserQuery = resetConversation
      ? undefined
      : [...messages].reverse().find((message) => message.role === 'user')?.text;
    const retrievalQuery = previousUserQuery && looksLikeFollowUp(query)
      ? `${previousUserQuery}. Pergunta complementar: ${query}`.slice(0, 300)
      : query;

    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', text: query };
    setMessages((current) => resetConversation ? [userMessage] : [...current, userMessage]);
    if (resetConversation) {
      setLastSearchPath(null);
      setFeedback({});
    }
    setDraft('');
    setLoading(true);
    setLoadingPreview([]);

    try {
      let filters: Record<string, string> = { q: retrievalQuery, category: 'all', city: '', country: '', businessType: '' };
      const interpretationResponse = await fetch('/api/search/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: retrievalQuery }),
      });
      const interpretation = await interpretationResponse.json().catch(() => null);
      if (interpretationResponse.ok && interpretation?.filters) filters = interpretation.filters;

      const resolvedSearchQuery = typeof filters.q === 'string' ? filters.q : retrievalQuery;
      const params = new URLSearchParams({ q: resolvedSearchQuery, pageSize: '8' });
      Object.entries(filters).forEach(([key, value]) => {
        if (value && key !== 'q' && !(key === 'category' && value === 'all')) params.set(key, value);
      });
      const searchPath = buildSearchPath(resolvedSearchQuery, params);
      setLastSearchPath(searchPath);

      const searchResponse = await fetch(`/api/search?${params.toString()}`, { cache: 'no-store' });
      const searchPayload = await searchResponse.json().catch(() => null);
      if (!searchResponse.ok || !searchPayload) throw new Error(searchPayload?.error || 'Não foi possível consultar a comunidade.');
      const context = buildContext(searchPayload);
      setLoadingPreview(context.slice(0, 5).map((item) => ({
        id: item.id,
        label: item.title,
        href: item.href,
        type: item.type,
      })));

      const assistantResponse = await fetch('/api/search/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          context,
          language,
          stream: true,
          history: resetConversation ? [] : messages.slice(-6).map(({ role, text }) => ({ role, text: text.trim().slice(0, 600) })),
        }),
      });

      // Resposta em tempo real: o texto do Gringo aparece enquanto é escrito (uma linha JSON por evento).
      if (assistantResponse.ok && assistantResponse.body && (assistantResponse.headers.get('content-type') ?? '').includes('ndjson')) {
        const assistantId = crypto.randomUUID();
        const reader = assistantResponse.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        let started = false;
        let finalEvent: { answer?: string; references?: AssistantReference[]; followUps?: string[] } | null = null;

        const handleEvent = (event: { type?: string; text?: string; answer?: string; references?: AssistantReference[]; followUps?: string[] }) => {
          if (event.type === 'delta' && event.text) {
            if (!started) {
              started = true;
              setLoadingPreview([]);
              setMessages((current) => [...current, { id: assistantId, role: 'assistant', text: event.text ?? '', streaming: true }]);
            } else {
              setMessages((current) => current.map((message) => (message.id === assistantId ? { ...message, text: message.text + (event.text ?? '') } : message)));
            }
          } else if (event.type === 'done') {
            finalEvent = event;
          }
        };

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          pending += decoder.decode(value, { stream: true });
          const lines = pending.split('\n');
          pending = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.trim()) continue;
            try { handleEvent(JSON.parse(line)); } catch { /* linha incompleta ou inválida: ignora */ }
          }
        }
        if (pending.trim()) {
          try { handleEvent(JSON.parse(pending)); } catch { /* ignora */ }
        }

        const result = finalEvent as { answer?: string; references?: AssistantReference[]; followUps?: string[] } | null;
        if (!result?.answer) throw new Error('Não foi possível gerar a resposta.');
        const finished: ChatMessage = { id: assistantId, role: 'assistant', text: result.answer, references: result.references || [], suggestions: result.followUps || [] };
        setMessages((current) => (started ? current.map((message) => (message.id === assistantId ? finished : message)) : [...current, finished]));
      } else {
        const assistantPayload = await assistantResponse.json().catch(() => null);
        if (!assistantResponse.ok || !assistantPayload?.answer) throw new Error(assistantPayload?.error || 'Não foi possível gerar a resposta.');

        setMessages((current) => [...current, {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: assistantPayload.answer,
          references: assistantPayload.references || [],
          suggestions: assistantPayload.followUps || [],
        }]);
      }
    } catch (error) {
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: getUserErrorMessage(error, 'Não foi possível responder agora. Tente novamente.'),
        error: true,
      }]);
    } finally {
      setLoading(false);
      setLoadingPreview([]);
    }
  };

  useEffect(() => {
    if (!open || !autoSubmitRequest || handledAutoSubmitRef.current === autoSubmitRequest.id) return;
    handledAutoSubmitRef.current = autoSubmitRequest.id;
    void ask(autoSubmitRequest.query, { resetConversation: true });
  }, [autoSubmitRequest, open]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(draft);
  };

  const startNewQuestion = () => {
    setMessages([]);
    setDraft('');
    setLastSearchPath(null);
    setFeedback({});
  };

  const shareAnswer = async (message: ChatMessage) => {
    const shareData = { title: 'Resposta do Gringoou', text: message.text };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(message.text);
        setCopiedMessageId(message.id);
        window.setTimeout(() => setCopiedMessageId(null), 1800);
      }
    } catch {
      // O usuário pode cancelar o compartilhamento sem afetar a conversa.
    }
  };

  if (!open) return null;
  const latestAssistantSuggestions = [...messages].reverse()
    .find((message) => message.role === 'assistant' && !message.error)?.suggestions || [];

  const cityLabel = regionLabel.split(',')[0].trim();
  const isEmpty = messages.length === 0;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-bg text-text" role="dialog" aria-modal="true" aria-label={tx('Assistente da comunidade')}>
      {/* Tom azulado suave no fundo e brilho azul na base da tela. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,125,235,0.025),rgba(0,125,235,0.06))]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-[radial-gradient(ellipse_70%_65%_at_50%_100%,rgba(0,125,235,0.14),transparent_72%)]" />
      <header className="relative z-10 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-4 sm:px-12 sm:py-6">
        <span className="flex items-center gap-2 justify-self-start text-lg font-bold tracking-tight text-brand-strong-hover">
          <GringoStar size={20} className="text-brand-500" />
          {tx('Gringo')}
        </span>
        <span
          className="inline-flex max-w-[44vw] items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold text-text shadow-[0_2px_12px_rgba(15,43,99,0.08)]"
          title={`${tx('Respostas da comunidade em')} ${regionLabel}`}
        >
          <MapPin size={15} className="shrink-0 text-brand-500" aria-hidden="true" />
          <span className="truncate">{cityLabel}</span>
        </span>
        <CloseButton tone="raised" onClick={onClose} className="justify-self-end" />
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 sm:px-6 ${isEmpty ? 'pb-56 sm:pb-64' : 'pb-52 pt-4 sm:pt-8'}`}>
          {isEmpty ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <span className="flex h-[76px] w-[76px] items-center justify-center rounded-[24px] bg-gradient-to-br from-[#4aa9ff] to-[#0a74f0] text-white shadow-[0_18px_44px_rgba(0,125,235,0.32)] sm:h-[88px] sm:w-[88px] sm:rounded-[28px]">
                <GringoStar size={40} />
              </span>
              <h3 className="mt-8 max-w-[22ch] text-[32px] font-medium leading-[1.12] tracking-[-0.03em] text-text sm:mt-10 sm:max-w-[700px] sm:text-[58px]">
                {tx('Oi, vizinho! O que você procura por aqui?')}
              </h3>
              <p className="mt-4 hidden max-w-md text-[17px] leading-7 text-slate-500 sm:block">
                {tx('Negócios, vagas, moradias e eventos da comunidade.')}
              </p>
            </div>
          ) : (
            <div className="space-y-7">
              {messages.map((message) => (
                <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'block'}>
                  {message.role === 'user' ? (
                    <div className="max-w-[88%] rounded-3xl rounded-br-md bg-brand-strong-hover px-5 py-3 text-sm font-semibold leading-6 text-white shadow-sm">{message.text}</div>
                  ) : (
                    <div className={message.error ? 'rounded-2xl border border-red-100 bg-red-50 p-4 text-sm leading-6 text-red-700' : ''}>
                      {!message.error ? <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500 text-white"><Sparkles size={14} /></span> {tx('Gringo')}</div> : null}
                      <p className="whitespace-pre-line text-sm leading-6 text-slate-800 sm:text-[15px]">{message.text}{message.streaming ? <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-brand-500 align-middle" /> : null}</p>
                      {message.references?.length ? <div className="mt-5 grid gap-2 sm:grid-cols-2">{message.references.map((reference) => <Link key={reference.id} href={reference.href} onClick={onClose} className="group flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-surface px-4 py-3 shadow-sm transition hover:border-brand-200 hover:bg-brand-50"><span className="truncate text-xs font-bold text-slate-700 group-hover:text-brand-700">{tx(reference.label)}</span><ExternalLink size={14} className="shrink-0 text-brand-500" /></Link>)}</div> : null}
                      {!message.error ? <div className="mt-4 flex items-center gap-1 border-t border-slate-100 pt-3"><button type="button" onClick={() => setFeedback((current) => ({ ...current, [message.id]: 'up' }))} className={`flex h-9 w-9 items-center justify-center rounded-full transition ${feedback[message.id] === 'up' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:bg-slate-100'}`} aria-label={tx('Resposta útil')}><ThumbsUp size={16} /></button><button type="button" onClick={() => setFeedback((current) => ({ ...current, [message.id]: 'down' }))} className={`flex h-9 w-9 items-center justify-center rounded-full transition ${feedback[message.id] === 'down' ? 'bg-slate-200 text-slate-800' : 'text-slate-500 hover:bg-slate-100'}`} aria-label={tx('Resposta não foi útil')}><ThumbsDown size={16} /></button><button type="button" onClick={() => void shareAnswer(message)} className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100" aria-label={tx('Compartilhar resposta')}>{copiedMessageId === message.id ? <Check size={16} /> : <Share2 size={16} />}{copiedMessageId === message.id ? tx('Copiado') : ''}</button></div> : null}
                    </div>
                  )}
                </div>
              ))}
              {!loading && messages.at(-1)?.role === 'assistant' && !messages.at(-1)?.error && latestAssistantSuggestions.length ? <section><p className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-800">{tx('Continue explorando')} <Sparkles size={14} className="text-brand-500" /></p><div className="flex flex-wrap gap-2">{latestAssistantSuggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void ask(suggestion)} className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-left text-xs font-bold text-slate-700 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700">{suggestion}</button>)}</div></section> : null}
              {loading && !messages.at(-1)?.streaming ? (
                <div className="space-y-4 rounded-[26px] border border-brand-100 bg-brand-50/70 px-4 py-4 text-sm text-slate-700 shadow-sm">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 text-white">
                      <LoaderCircle size={18} className="animate-spin" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900">{loadingSteps[loadingStepIndex]}</p>
                      <p className="mt-0.5 text-xs font-medium text-slate-500">{tx('Resumo gerado a partir do que a comunidade já publicou.')}</p>
                    </div>
                  </div>
                  {loadingPreview.length ? (
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{tx('Encontrado na comunidade')}</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {loadingPreview.map((reference) => (
                          <Link key={reference.id} href={reference.href} onClick={onClose} className="flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:text-brand-700">
                            <span className="truncate">{tx(reference.label)}</span>
                            <ExternalLink size={13} className="shrink-0 text-brand-500" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: 4 }).map((_, index) => (
                        <span key={index} className="h-2 w-2 animate-pulse rounded-full bg-brand-300" style={{ animationDelay: `${index * 160}ms` }} />
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
              <div ref={endRef} />
            </div>
          )}
        </div>
      </main>

      <footer className={`fixed inset-x-0 bottom-0 z-10 px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:pb-8 ${isEmpty ? '' : 'bg-gradient-to-t from-bg via-bg/95 to-transparent pt-10'}`}>
        <div className="mx-auto w-full max-w-[900px]">
          {isEmpty ? (
            <div className="mb-5 flex flex-wrap justify-center gap-2.5 sm:mb-6 sm:gap-3">
              {quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => void ask(chip.question)}
                  disabled={loading}
                  className="rounded-full bg-surface px-4 py-2.5 text-sm font-medium text-text shadow-[0_2px_10px_rgba(15,43,99,0.07)] transition hover:text-brand-strong hover:shadow-[0_4px_16px_rgba(15,43,99,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-60 sm:px-6 sm:py-3 sm:text-[15px]"
                >
                  {tx(chip.label)}
                </button>
              ))}
            </div>
          ) : null}
          <form onSubmit={submit} className="rounded-[28px] bg-surface p-4 shadow-[0_18px_54px_rgba(15,43,99,0.10)] transition focus-within:ring-1 focus-within:ring-brand-200 sm:rounded-[32px] sm:p-5">
            <input
              ref={inputRef}
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={voiceListening ? tx('Ouvindo... fale agora') : tx('Pergunte ao Gringo...')}
              aria-label={tx('Pergunte ao Gringo...')}
              maxLength={300}
              className="block w-full bg-transparent px-1 py-2 text-lg text-text outline-none placeholder:text-slate-400 sm:text-xl"
            />
            <div className="mt-3 flex items-center gap-2 sm:mt-4">
              <button
                type="button"
                onClick={() => { startNewQuestion(); inputRef.current?.focus(); }}
                aria-label={tx('Nova pergunta')}
                title={tx('Nova pergunta')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 sm:h-12 sm:w-12"
              >
                <Plus size={20} aria-hidden="true" />
              </button>
              <span className="flex-1" />
              {voiceSupported ? (
                <button
                  type="button"
                  onClick={toggleVoice}
                  disabled={loading}
                  aria-label={voiceListening ? tx('Parar pesquisa por voz') : tx('Perguntar por voz')}
                  title={voiceListening ? tx('Ouvindo...') : tx('Perguntar por voz')}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-40 ${voiceListening ? 'animate-pulse bg-red-50 text-red-500' : 'text-slate-500 hover:bg-slate-100 hover:text-brand-strong'}`}
                >
                  <Mic size={20} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="submit"
                disabled={!draft.trim() || loading}
                aria-label={tx('Enviar pergunta')}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#4aa9ff] to-[#1380f2] text-white shadow-[0_6px_16px_rgba(0,125,235,0.30)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 disabled:opacity-70 sm:h-[58px] sm:w-[58px]"
              >
                <ArrowUp size={24} aria-hidden="true" />
              </button>
            </div>
          </form>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 text-xs text-slate-500">
            <span>{tx('O Gringo usa IA e conteúdo público da comunidade.')}</span>
            {lastSearchPath ? <button type="button" onClick={() => { onClose(); router.push(lastSearchPath); }} className="font-bold text-brand-strong">{tx('Ver resultados')}</button> : null}
          </div>
        </div>
      </footer>
    </div>
  );
}
