'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mic, Search, Sparkles } from 'lucide-react';
import { useVoiceRecognition } from '@/hooks/useVoiceRecognition';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type UnifiedSearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  onFilterClick?: () => void;
  onVoiceResult?: (transcript: string) => void;
  onVoiceError?: (message: string) => void;
  filterLoading?: boolean;
  animatedTerms?: string[];
  animatedIndex?: number;
  staticPlaceholder?: string;
  className?: string;
};

const UnifiedSearchInput: React.FC<UnifiedSearchInputProps> = ({
  value,
  onChange,
  onSubmit,
  onFilterClick,
  onVoiceResult,
  onVoiceError,
  filterLoading = false,
  animatedTerms,
  animatedIndex = 0,
  staticPlaceholder,
  className = '',
}) => {
  const { tx } = useLanguage();
  const [focused, setFocused] = useState(false);
  const { t } = useLanguage();
  const [suggestions, setSuggestions] = useState<Array<{ id: string; label: string; meta: string; href: string }>>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const cacheRef = useRef(new Map<string, { expiresAt: number; items: typeof suggestions }>());
  const { supported: voiceSupported, listening, toggle: handleVoiceSearch } = useVoiceRecognition({
    onResult: (transcript) => {
      onChange(transcript);
      if (onVoiceResult) {
        onVoiceResult(transcript);
      } else {
        window.setTimeout(() => onFilterClick?.(), 0);
      }
    },
    onError: (message) => onVoiceError?.(message),
  });

  useEffect(() => {
    if (!focused || (value.trim().length > 0 && value.trim().length < 2)) { setSuggestions([]); return; }
    const key = value.trim().toLocaleLowerCase('pt-BR');
    const cached = cacheRef.current.get(key);
    if (cached && cached.expiresAt > Date.now()) { setSuggestions(cached.items); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        const response = await fetch(`/api/search/suggestions${key ? `?q=${encodeURIComponent(key)}` : ''}`, { signal: controller.signal });
        const payload = await response.json().catch(() => null);
        const items = response.ok && Array.isArray(payload?.suggestions) ? payload.suggestions : [];
        cacheRef.current.set(key, { expiresAt: Date.now() + 60_000, items });
        setSuggestions(items);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setSuggestions([]);
      } finally { if (!controller.signal.aborted) setSuggestionsLoading(false); }
    }, key ? 350 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [focused, value]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
      className={`relative flex items-center rounded-full border border-slate-200 bg-surface shadow-sm transition-all theme-outline-ring ${className}`}
    >
      {!value && animatedTerms && animatedTerms.length > 0 ? (
        <div className={`pointer-events-none absolute inset-y-0 left-12 flex min-w-0 items-center overflow-hidden whitespace-nowrap text-sm text-slate-400 ${onFilterClick ? (voiceSupported && onVoiceResult ? 'right-32' : 'right-20') : 'right-4'}`}>
          <span>{t('header.find')}&nbsp;</span>
          <span key={animatedTerms[animatedIndex]} className="theme-text animate-in font-bold fade-in duration-300">
            {animatedTerms[animatedIndex]}
          </span>
        </div>
      ) : null}
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => window.setTimeout(() => setFocused(false), 150)}
        placeholder={listening ? t('search.listeningNow') : !animatedTerms ? staticPlaceholder : ''}
        className={`h-full w-full bg-transparent pl-12 text-base text-slate-700 outline-none ${onFilterClick ? (voiceSupported && onVoiceResult ? 'pr-32' : 'pr-20') : 'pr-4'}`}
      />
      <button
        type="submit"
        aria-label={t('search.run')}
        className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
      >
        <Search size={20} aria-hidden="true" />
      </button>
      {onFilterClick ? (
        <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
          {voiceSupported && onVoiceResult ? (
            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label={listening ? t('search.stopVoice') : t('search.voiceAi')}
              title={listening ? t('search.listening') : t('search.voice')}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${listening ? 'animate-pulse bg-red-50 text-red-500' : 'text-slate-400 hover:bg-slate-100 hover:text-brand-500'}`}
            >
              <Mic size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onFilterClick}
            disabled={filterLoading}
            aria-label={`${tx('IA')}: ${t('search.openAi')}`}
            title={t('search.ai')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-strong text-white transition hover:bg-brand-strong-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
          >
            <Sparkles size={16} aria-hidden="true" className={filterLoading ? 'animate-pulse' : ''} />
          </button>
        </div>
      ) : null}
      {focused && (suggestionsLoading || suggestions.length > 0) ? (
        <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-xl">
          {suggestionsLoading && suggestions.length === 0 ? <p className="px-3 py-3 text-xs text-slate-500">{t('search.loadingSuggestions')}</p> : null}
          {suggestions.map((suggestion) => (
            <Link key={suggestion.id} href={suggestion.href} className="block rounded-xl px-3 py-2.5 transition hover:bg-brand-50" onMouseDown={(event) => event.preventDefault()}>
              <span className="block truncate text-sm font-semibold text-slate-800">{tx(suggestion.label)}</span>
              <span className="block truncate text-[11px] text-slate-500">{suggestion.meta}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </form>
  );
};

export default UnifiedSearchInput;
