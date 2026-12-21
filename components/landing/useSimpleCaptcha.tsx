'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { FieldError, FieldLabel, formFieldClassName } from '@/components/ui/FormField';

/**
 * Captcha de soma dos formulários da versão Brasil. Usa a mesma pergunta assinada do "Fale conosco"
 * (GET /api/contact); quem confere a resposta é o servidor.
 */
export function useSimpleCaptcha(enabled = true) {
  const [captcha, setCaptcha] = useState<{ question: string; token: string } | null>(null);
  const [answer, setAnswer] = useState('');

  const reload = useCallback(async () => {
    setAnswer('');
    try {
      const response = await fetch('/api/contact', { cache: 'no-store' });
      setCaptcha(response.ok ? await response.json() : null);
    } catch {
      setCaptcha(null);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { question: captcha?.question, token: captcha?.token ?? '', answer, setAnswer, reload };
}

export function CaptchaField({ id, captcha, error, disabled, onChange }: {
  id: string;
  captcha: ReturnType<typeof useSimpleCaptcha>;
  /** Mensagem já traduzida. */
  error?: string;
  disabled?: boolean;
  onChange?: () => void;
}) {
  const { tx } = useLanguage();
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel htmlFor={id} className="sr-only">{tx('Verificação')}</FieldLabel>
      <div className="flex items-center gap-3">
        <span className="flex h-12 min-w-[96px] shrink-0 select-none items-center justify-center rounded-2xl bg-wash-1 px-4 text-base font-semibold text-ink-3" aria-live="polite">
          {captcha.question ? `${captcha.question} =` : '…'}
        </span>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          placeholder={tx('Resultado')}
          value={captcha.answer}
          disabled={disabled}
          onChange={(event) => {
            captcha.setAnswer(event.target.value.replace(/\D/g, ''));
            onChange?.();
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={formFieldClassName(error ? 'error' : 'default', 'min-w-0 flex-1')}
        />
      </div>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}
