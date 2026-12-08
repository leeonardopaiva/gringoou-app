'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { contactSchema } from '@/lib/contact';
import { sanitizeUserMessage } from '@/lib/user-error';

export type ContactValues = { name: string; email: string; message: string; website: string; captchaAnswer: string };
export type ContactErrors = Partial<Record<'name' | 'email' | 'message' | 'captchaAnswer', string>>;

const EMPTY: ContactValues = { name: '', email: '', message: '', website: '', captchaAnswer: '' };

/**
 * Lógica do "Fale conosco" (captcha de soma assinado pelo servidor, validação com o mesmo schema da rota, envio
 * para /api/contact, honeypot em `website`). A página usa este hook; nada da proteção fica no componente visual.
 * `composeMessage` permite acrescentar linhas (assunto, país, telefone) à mensagem sem mudar a API.
 */
export function useContactForm(composeMessage?: (message: string) => string) {
  const { tx } = useLanguage();
  const [values, setValues] = useState<ContactValues>(EMPTY);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'success'>('idle');
  const [captcha, setCaptcha] = useState<{ question: string; token: string } | null>(null);

  const loadCaptcha = useCallback(async () => {
    try {
      const response = await fetch('/api/contact', { cache: 'no-store' });
      setCaptcha(response.ok ? await response.json() : null);
    } catch {
      setCaptcha(null);
    }
  }, []);

  useEffect(() => {
    void loadCaptcha();
  }, [loadCaptcha]);

  const set = (field: keyof ContactValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  /** Valida os campos extras da página antes; `extraOk` false interrompe o envio. */
  const submit = async (event: FormEvent, extraOk = true) => {
    event.preventDefault();
    if (status === 'sending') return;
    if (!captcha) {
      setFormError(tx('Não foi possível carregar a verificação. Tente novamente.'));
      void loadCaptcha();
      return;
    }
    const raw = contactSchema.safeParse({ ...values, captchaToken: captcha.token });
    const next: ContactErrors = {};
    if (!raw.success) {
      for (const issue of raw.error.issues) {
        const field = issue.path[0] as keyof ContactErrors;
        if (field && !next[field]) next[field] = issue.message;
      }
    }
    setErrors(next);
    if (!raw.success || !extraOk) return;

    const payload = { ...raw.data, message: composeMessage ? composeMessage(raw.data.message) : raw.data.message };
    const parsed = contactSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors({ message: parsed.error.issues[0]?.message ?? 'Mensagem muito longa.' });
      return;
    }
    setStatus('sending');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        setFormError(sanitizeUserMessage(data?.error, 'Não foi possível enviar agora. Tente novamente.'));
        if (data?.captcha === 'retry') {
          setValues((current) => ({ ...current, captchaAnswer: '' }));
          void loadCaptcha();
        }
        setStatus('idle');
        return;
      }
      setStatus('success');
    } catch {
      setFormError(tx('Não conseguimos conectar agora. Confira sua internet e tente novamente.'));
      setStatus('idle');
    }
  };

  const reset = () => {
    setValues(EMPTY);
    setErrors({});
    setFormError(null);
    setStatus('idle');
    void loadCaptcha();
  };

  return { values, set, errors, formError, status, captcha, submit, reset };
}
