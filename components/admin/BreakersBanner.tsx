'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { useRootAdmin } from '@/hooks/useRootAdmin';

/** Aviso fixo no topo do admin enquanto houver algo pausado. Falha em silêncio (não derruba o painel). */
export default function BreakersBanner() {
  const { tx } = useLanguage();
  const isRoot = useRootAdmin() === true;
  const [paused, setPaused] = useState<Array<{ key: string; label: string }>>([]);

  useEffect(() => {
    let ignore = false;
    void fetch('/api/admin/breakers/summary', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!ignore && Array.isArray(payload?.paused)) setPaused(payload.paused); })
      .catch(() => undefined);
    return () => { ignore = true; };
  }, []);

  if (!paused.length) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-100 px-4 py-2.5 text-sm font-semibold text-amber-900 sm:px-7">
      <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />
      <span>{tx('Há funções pausadas')}: {paused.map((item) => tx(item.label)).join(', ')}.</span>
      {isRoot ? <Link href="/admin/features" className="underline underline-offset-2">{tx('Abrir funcionalidades')}</Link> : null}
    </div>
  );
}
