'use client';

import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import Link from 'next/link';
import { ArrowUp, Check, ExternalLink, LoaderCircle, MapPin, Mic, Minus, Plus, Share2, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { SectionShortcut } from '@/components/navigation/shortcuts';
import { CloseButton } from '@/components/ui/CloseButton';
import { useLanguage } from '@/components/i18n/LanguageProvider';

/**
 * Peças visuais do Assistente Gringo (CommunityAssistantModal). Só apresentação: o estado, as chamadas de API
 * e o fluxo da conversa continuam no modal. O markup e as classes foram movidos sem alteração.
 */

export type AssistantReference = { id: string; label: string; href: string; type: string };

/** Estrela de quatro pontas da marca do Gringo. */
export const GringoStar = ({ size, className }: { size: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 1.5c.7 6.2 4.3 9.8 10.5 10.5-6.2.7-9.8 4.3-10.5 10.5C11.3 16.3 7.7 12.7 1.5 12 7.7 11.3 11.3 7.7 12 1.5Z" />
  </svg>
);

/** Fundo da tela: tom azulado suave e brilho azul na base. */
export const AssistantBackdrop = () => (
  <>
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,125,235,0.025),rgba(0,125,235,0.06))]" />
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-[radial-gradient(ellipse_70%_65%_at_50%_100%,rgba(0,125,235,0.14),transparent_72%)]" />
  </>
);

/** Cabeçalho: marca à esquerda, cidade no centro e botão de fechar à direita. */
export function AssistantHeader({ cityLabel, regionLabel, onClose }: { cityLabel: string; regionLabel: string; onClose: () => void }) {
  const { tx } = useLanguage();
  return (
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
  );
}

/** Primeiro nome de quem está logada(o); vazio quando não há nome. */
export const getAssistantFirstName = (userName?: string | null) => userName?.trim().split(/\s+/)[0] || '';

/** Estado vazio: ícone da marca, saudação e subtítulo. */
export function AssistantEmptyHero({ userName }: { userName?: string | null }) {
  const { tx } = useLanguage();
  const firstName = getAssistantFirstName(userName);
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <span className="flex h-[76px] w-[76px] items-center justify-center rounded-[24px] bg-gradient-to-br from-[#4aa9ff] to-[#0a74f0] text-white shadow-[0_18px_44px_rgba(0,125,235,0.32)] sm:h-[88px] sm:w-[88px] sm:rounded-[28px]">
        <GringoStar size={40} />
      </span>
      <h3 data-testid="assistant-title" className="mt-8 max-w-[22ch] text-[32px] font-medium leading-[1.12] tracking-[-0.03em] text-text sm:mt-10 sm:max-w-[700px] sm:text-[58px]">
        {firstName ? `${tx('Oi,')} ${firstName}! ${tx('Sou o Gringo. O que você busca?')}` : tx('Oi! Sou o Gringo. O que você busca?')}
      </h3>
      <p data-testid="assistant-subtitle" className="mt-4 max-w-md text-base leading-7 text-slate-500 sm:text-[17px]">
        {tx('É só perguntar! Eu encontro o melhor da comunidade brasileira perto de você.')}
      </p>
    </div>
  );
}

/**
 * Atalhos da tela inicial: um chip por botão principal da Home (mesmos ícones e rotas) numa faixa que rola na
 * horizontal. O chip "+" no fim revela as demais seções (Notícias, Grupos) na mesma faixa.
 */
export function AssistantQuickChips({ chips, extraChips, disabled, onSelect }: { chips: SectionShortcut[]; extraChips: SectionShortcut[]; disabled: boolean; onSelect: (href: string) => void }) {
  const { t, tx } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const firstExtraRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (expanded) firstExtraRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [expanded]);
  const chipClass = 'flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-surface px-4 text-sm font-medium text-text shadow-[0_2px_10px_rgba(15,43,99,0.07)] transition hover:text-brand-strong hover:shadow-[0_4px_16px_rgba(15,43,99,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-60 sm:px-5 sm:text-[15px]';
  const renderChip = (chip: SectionShortcut, ref?: React.Ref<HTMLButtonElement>) => {
    const Icon = chip.icon;
    return (
      <button key={chip.href} ref={ref} type="button" onClick={() => onSelect(chip.href)} disabled={disabled} className={chipClass}>
        <Icon size={16} className="text-brand-600" aria-hidden="true" />
        {t(chip.labelKey)}
      </button>
    );
  };
  return (
    <div data-testid="assistant-chips" className="scrollbar-hide -mx-4 mb-5 overflow-x-auto px-4 py-1 sm:mb-6" role="group" aria-label={tx('Atalhos')}>
      <div className="mx-auto flex w-max gap-2.5">
        {chips.map((chip) => renderChip(chip))}
        {expanded ? extraChips.map((chip, index) => renderChip(chip, index === 0 ? firstExtraRef : undefined)) : null}
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={expanded ? tx('Mostrar menos atalhos') : tx('Mostrar mais atalhos')}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-brand-600 shadow-[0_2px_10px_rgba(15,43,99,0.07)] transition hover:shadow-[0_4px_16px_rgba(15,43,99,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
        >
          {expanded ? <Minus size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

/** Balão da pessoa. */
export const AssistantUserBubble = ({ text }: { text: string }) => (
  <div className="max-w-[88%] rounded-3xl rounded-br-md bg-brand-strong-hover px-5 py-3 text-sm font-semibold leading-6 text-white shadow-sm">{text}</div>
);

/** Etiqueta "Gringo" acima da resposta. */
export function AssistantLabel() {
  const { tx } = useLanguage();
  return (
    <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-500">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500 text-white"><Sparkles size={14} /></span> {tx('Gringo')}
    </div>
  );
}

/** Texto da resposta (com cursor piscando enquanto chega em tempo real). */
export const AssistantAnswerText = ({ text, streaming }: { text: string; streaming?: boolean }) => (
  <p className="whitespace-pre-line text-sm leading-6 text-slate-800 sm:text-[15px]">{text}{streaming ? <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-brand-500 align-middle" /> : null}</p>
);

/** Cartões de referência (links para negócios, eventos etc.) abaixo da resposta. */
export function AssistantReferenceLinks({ references, onNavigate }: { references: AssistantReference[]; onNavigate: () => void }) {
  const { tx } = useLanguage();
  return (
    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      {references.map((reference) => (
        <Link key={reference.id} href={reference.href} onClick={onNavigate} className="group flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-surface px-4 py-3 shadow-sm transition hover:border-brand-200 hover:bg-brand-50">
          <span className="truncate text-xs font-bold text-slate-700 group-hover:text-brand-700">{tx(reference.label)}</span>
          <ExternalLink size={14} className="shrink-0 text-brand-500" />
        </Link>
      ))}
    </div>
  );
}

/** Útil / não útil / compartilhar. */
export function AssistantMessageActions({ feedback, copied, onFeedback, onShare }: { feedback?: 'up' | 'down'; copied: boolean; onFeedback: (kind: 'up' | 'down') => void; onShare: () => void }) {
  const { tx } = useLanguage();
  return (
    <div className="mt-4 flex items-center gap-1 border-t border-slate-100 pt-3">
      <button type="button" onClick={() => onFeedback('up')} className={`flex h-9 w-9 items-center justify-center rounded-full transition ${feedback === 'up' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:bg-slate-100'}`} aria-label={tx('Resposta útil')}><ThumbsUp size={16} /></button>
      <button type="button" onClick={() => onFeedback('down')} className={`flex h-9 w-9 items-center justify-center rounded-full transition ${feedback === 'down' ? 'bg-slate-200 text-slate-800' : 'text-slate-500 hover:bg-slate-100'}`} aria-label={tx('Resposta não foi útil')}><ThumbsDown size={16} /></button>
      <button type="button" onClick={onShare} className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100" aria-label={tx('Compartilhar resposta')}>{copied ? <Check size={16} /> : <Share2 size={16} />}{copied ? tx('Copiado') : ''}</button>
    </div>
  );
}

/** "Continue explorando": sugestões de próxima pergunta. */
export function AssistantSuggestions({ suggestions, onSelect }: { suggestions: string[]; onSelect: (suggestion: string) => void }) {
  const { tx } = useLanguage();
  return (
    <section>
      <p className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-800">{tx('Continue explorando')} <Sparkles size={14} className="text-brand-500" /></p>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((suggestion) => (
          <button key={suggestion} type="button" onClick={() => onSelect(suggestion)} className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-left text-xs font-bold text-slate-700 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700">{suggestion}</button>
        ))}
      </div>
    </section>
  );
}

/** Cartão de carregamento: etapa atual e, quando já existe, o que foi encontrado na comunidade. */
export function AssistantLoadingCard({ stepLabel, preview, onNavigate }: { stepLabel: string; preview: AssistantReference[]; onNavigate: () => void }) {
  const { tx } = useLanguage();
  return (
    <div className="space-y-4 rounded-[26px] border border-brand-100 bg-brand-50/70 px-4 py-4 text-sm text-slate-700 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 text-white">
          <LoaderCircle size={18} className="animate-spin" />
        </span>
        <div className="min-w-0">
          <p className="font-extrabold text-slate-900">{stepLabel}</p>
          <p className="mt-0.5 text-xs font-medium text-slate-500">{tx('Resumo gerado a partir do que a comunidade já publicou.')}</p>
        </div>
      </div>
      {preview.length ? (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{tx('Encontrado na comunidade')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {preview.map((reference) => (
              <Link key={reference.id} href={reference.href} onClick={onNavigate} className="flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:text-brand-700">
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
  );
}

type ComposerProps = {
  inputRef?: RefObject<HTMLInputElement | null>;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  loading: boolean;
  voiceSupported: boolean;
  voiceListening: boolean;
  onToggleVoice: () => void;
  autoFocus?: boolean;
};

/** Campo de pergunta com botões de voz e enviar (o "+" de nova pergunta foi removido). */
export function AssistantComposer({ inputRef, draft, onDraftChange, onSubmit, loading, voiceSupported, voiceListening, onToggleVoice, autoFocus = true }: ComposerProps) {
  const { tx } = useLanguage();
  return (
    <form onSubmit={onSubmit} className="rounded-[28px] bg-surface p-4 shadow-[0_18px_54px_rgba(15,43,99,0.10)] transition focus-within:ring-1 focus-within:ring-brand-200 sm:rounded-[32px] sm:p-5">
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={voiceListening ? tx('Ouvindo... fale agora') : tx('Pergunte ao Gringo...')}
        aria-label={tx('Pergunte ao Gringo...')}
        maxLength={300}
        className="block w-full bg-transparent px-1 py-2 text-lg text-text outline-none placeholder:text-slate-400 sm:text-xl"
      />
      <div className="mt-3 flex items-center gap-2 sm:mt-4">
        <span className="flex-1" />
        {voiceSupported ? (
          <button
            type="button"
            onClick={onToggleVoice}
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
  );
}

/** Aviso de IA e atalho "Ver resultados" abaixo do campo. */
export function AssistantFootnote({ onSeeResults }: { onSeeResults?: () => void }) {
  const { tx } = useLanguage();
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 text-xs text-slate-500">
      <span>{tx('O Gringo usa IA e conteúdo público da comunidade.')}</span>
      {onSeeResults ? <button type="button" onClick={onSeeResults} className="font-bold text-brand-strong">{tx('Ver resultados')}</button> : null}
    </div>
  );
}
