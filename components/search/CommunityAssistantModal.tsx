'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AssistantAnswerText, AssistantBackdrop, AssistantComposer, AssistantEmptyHero, AssistantFootnote, AssistantHeader, AssistantLabel,
  AssistantLoadingCard, AssistantMessageActions, AssistantQuickChips, AssistantReferenceLinks, AssistantSuggestions, AssistantUserBubble,
  type AssistantReference,
} from '@/components/assistant/AssistantParts';
import { buildSearchPath } from '@/lib/search-navigation';
import { useVoiceRecognition } from '@/hooks/useVoiceRecognition';
import { getUserErrorMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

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
      <AssistantBackdrop />
      <AssistantHeader cityLabel={cityLabel} regionLabel={regionLabel} onClose={onClose} />

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 sm:px-6 ${isEmpty ? 'pb-56 sm:pb-64' : 'pb-52 pt-4 sm:pt-8'}`}>
          {isEmpty ? (
            <AssistantEmptyHero />
          ) : (
            <div className="space-y-7">
              {messages.map((message) => (
                <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'block'}>
                  {message.role === 'user' ? (
                    <AssistantUserBubble text={message.text} />
                  ) : (
                    <div className={message.error ? 'rounded-2xl border border-red-100 bg-red-50 p-4 text-sm leading-6 text-red-700' : ''}>
                      {!message.error ? <AssistantLabel /> : null}
                      <AssistantAnswerText text={message.text} streaming={message.streaming} />
                      {message.references?.length ? <AssistantReferenceLinks references={message.references} onNavigate={onClose} /> : null}
                      {!message.error ? (
                        <AssistantMessageActions
                          feedback={feedback[message.id]}
                          copied={copiedMessageId === message.id}
                          onFeedback={(kind) => setFeedback((current) => ({ ...current, [message.id]: kind }))}
                          onShare={() => void shareAnswer(message)}
                        />
                      ) : null}
                    </div>
                  )}
                </div>
              ))}
              {!loading && messages.at(-1)?.role === 'assistant' && !messages.at(-1)?.error && latestAssistantSuggestions.length ? <AssistantSuggestions suggestions={latestAssistantSuggestions} onSelect={(suggestion) => void ask(suggestion)} /> : null}
              {loading && !messages.at(-1)?.streaming ? <AssistantLoadingCard stepLabel={loadingSteps[loadingStepIndex]} preview={loadingPreview} onNavigate={onClose} /> : null}
              <div ref={endRef} />
            </div>
          )}
        </div>
      </main>

      <footer className={`fixed inset-x-0 bottom-0 z-10 px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:pb-8 ${isEmpty ? '' : 'bg-gradient-to-t from-bg via-bg/95 to-transparent pt-10'}`}>
        <div className="mx-auto w-full max-w-[900px]">
          {isEmpty ? <AssistantQuickChips chips={quickChips} disabled={loading} onSelect={(question) => void ask(question)} /> : null}
          <AssistantComposer
            inputRef={inputRef}
            draft={draft}
            onDraftChange={setDraft}
            onSubmit={submit}
            loading={loading}
            voiceSupported={voiceSupported}
            voiceListening={voiceListening}
            onToggleVoice={toggleVoice}
            onNewQuestion={() => { startNewQuestion(); inputRef.current?.focus(); }}
          />
          <AssistantFootnote onSeeResults={lastSearchPath ? () => { onClose(); router.push(lastSearchPath); } : undefined} />
        </div>
      </footer>
    </div>
  );
}
