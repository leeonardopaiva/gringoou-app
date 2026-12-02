'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LocateFixed } from 'lucide-react';
import { waitlistSchema } from '@/lib/waitlist';
import { COUNTRY_CALLING_CODE_OPTIONS } from '@/lib/country-calling-codes';
import { sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { LANDING_SIGNIN_LINK_ENABLED } from '@/lib/landing-config';

const inputClassName =
  'w-full rounded-full border border-[#dde3ef] bg-white px-5 py-3 text-sm text-[#0f2b63] placeholder:text-[#8a94a8] focus:border-brand-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

export function WaitlistSection() {
  const { tx } = useLanguage();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [website, setWebsite] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const detectLocation = () => {
    if (!('geolocation' in navigator)) {
      setError(tx('Seu navegador não suporta localização. Selecione o país manualmente.'));
      return;
    }

    setLocating(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

        try {
          if (token) {
            const response = await fetch(
              `https://api.mapbox.com/geocoding/v5/mapbox.places/${longitude},${latitude}.json?access_token=${token}&types=country&limit=1`,
            );
            const data = await response.json().catch(() => null);
            const countryName = data?.features?.[0]?.text;
            if (countryName) {
              setCountry(countryName);
              setLocating(false);
              return;
            }
          }

          // Fallback: inferir o pais a partir do fuso horario.
          const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
          const match = COUNTRY_CALLING_CODE_OPTIONS.find((option) =>
            timeZone.toUpperCase().includes(option.iso2.toUpperCase()),
          );
          if (match) {
            setCountry(match.country);
          } else {
            setError(tx('Não foi possível detectar o país. Selecione manualmente.'));
          }
        } catch {
          setError(tx('Não foi possível detectar o país. Selecione manualmente.'));
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError(tx('Permita o acesso a localização para detectar o país automaticamente.'));
      },
      { timeout: 10000 },
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    const parsed = waitlistSchema.safeParse({ email, name, country, website });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setError(sanitizeUserMessage(data?.error, 'Não foi possível concluir agora. Tente novamente.'));
        return;
      }

      setSuccess(data?.message ?? 'Pronto! Você está na lista.');
    } catch {
      setError(tx('Não foi possível concluir agora. Tente novamente.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="lista" className="w-full scroll-mt-24">
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-4 rounded-[32px] bg-white px-6 py-7 text-center shadow-[0_8px_24px_rgba(15,43,99,0.08)] sm:px-8 lg:mx-0">
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold tracking-tight text-[#0f2b63] sm:text-2xl">
            {tx('Entre na lista de espera')}
          </h2>
          <p className="hidden text-[13px] leading-5 text-[#4a5672] sm:block">
            {tx('Seu acesso será liberado em breve. Deixe seu e-mail e avisamos você.')}
          </p>
        </div>

        {success ? (
          <p role="status" className="rounded-2xl bg-[#f0f7ff] px-4 py-4 text-sm font-semibold text-[#0f2b63]">
            {success}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-left" noValidate>
            <label htmlFor="waitlist-name" className="sr-only">
              {tx('Nome')}
            </label>
            <input
              id="waitlist-name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder={tx('Seu nome')}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClassName}
            />

            <label htmlFor="waitlist-email" className="sr-only">
              {tx('Email')}
            </label>
            <input
              id="waitlist-email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder={tx('Seu melhor email')}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value.toLowerCase())}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'waitlist-error' : undefined}
              className={inputClassName}
            />

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="waitlist-country" className="sr-only">
                  {tx('Pais onde você mora')}
                </label>
                <select
                  id="waitlist-country"
                  name="country"
                  autoComplete="country-name"
                  required
                  value={country}
                  onChange={(event) => setCountry(event.target.value)}
                  className={inputClassName}
                >
                  <option value="">{tx('Selecione o país')}</option>
                  {COUNTRY_CALLING_CODE_OPTIONS.map((option) => (
                    <option key={option.iso2} value={option.country}>
                      {option.country}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={detectLocation}
                disabled={locating}
                aria-label={tx('Usar minha localização')}
                title={tx('Usar minha localização')}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#dde3ef] bg-white text-brand-500 transition hover:bg-[#f0f7ff] disabled:opacity-60"
              >
                <LocateFixed size={18} className={locating ? 'animate-pulse' : ''} />
              </button>
            </div>

            {/* Honeypot: hidden from people and screen readers, bots tend to fill it. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label htmlFor="waitlist-website">{tx('Site')}</label>
              <input
                id="waitlist-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </div>

            {error && (
              <p id="waitlist-error" role="alert" className="text-sm font-semibold text-[#c2410c]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 rounded-full bg-brand-500 px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_8px_20px_rgba(0,134,255,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            >
              {loading ? tx('Enviando...') : tx('Quero entrar na lista')}
            </button>
          </form>
        )}

        {LANDING_SIGNIN_LINK_ENABLED ? (
          <div className="flex justify-center pt-1">
            <Link href="/login" className="text-sm font-bold text-brand-500 transition hover:text-brand-600">
              {tx('Já tem conta? Entrar')}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
