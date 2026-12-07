'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ContactModal } from './ContactModal';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { cn } from '@/lib/cn';

export type LandingNavKey = 'home' | 'community' | 'business';

const navigation: Array<{ key: LandingNavKey | 'contact'; label: string; href: string }> = [
  { key: 'home', label: 'Para você', href: '/' },
  { key: 'community', label: 'A comunidade', href: '/landing/community' },
  { key: 'business', label: 'Para empresas', href: '/landing/for-business' },
  { key: 'contact', label: 'Fale conosco', href: '#contato' },
];

/** Cabeçalho da landing e das páginas públicas. `active` marca o item da página atual (aria-current). */
export function LandingHeader({ active = 'home', wide = false }: { active?: LandingNavKey; wide?: boolean }) {
  const { tx } = useLanguage();
  const cta = tx('Entre na comunidade');
  const [contactOpen, setContactOpen] = useState(false);
  const tabsRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  // Celular: mostra a seta do lado em que ainda há itens escondidos.
  const updateEdges = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    updateEdges();
    window.addEventListener('resize', updateEdges);
    return () => window.removeEventListener('resize', updateEdges);
  }, [updateEdges]);
  const scrollTabs = (direction: 1 | -1) => tabsRef.current?.scrollBy({ left: direction * 160, behavior: 'smooth' });
  return (
    <header id="topo" className="mx-auto w-full max-w-[1440px]">
      <div className={cn('flex items-center justify-between gap-3 px-5 py-4 sm:gap-5 sm:px-8 sm:py-5 lg:px-12 xl:px-16', wide && 'xl:px-[120px]')}>
        <Link href="/" aria-label={tx('Ir para a página inicial da Gringoou')} className="flex min-h-11 shrink-0 items-center transition-transform duration-300 hover:scale-[1.03]">
          <Image
            src="/assets/gringoou-logo.png"
            alt={tx('Gringoou')}
            width={183}
            height={47}
            priority
            className="h-[38px] w-auto object-contain sm:h-[47px]"
          />
        </Link>
        <div className="hidden items-center gap-4 lg:flex xl:gap-6">
          <nav aria-label={tx('Navegação principal')} className="flex items-center">
            {navigation.map((item, index) => item.key === 'contact' ? (
              <button key={item.key} type="button" onClick={() => setContactOpen(true)} className="flex min-h-11 items-center border-l border-line-soft px-4 text-sm font-semibold text-ink-3 transition-opacity hover:opacity-65 xl:px-6">
                {tx(item.label)}
              </button>
            ) : (
              <Link
                key={item.key}
                href={item.href}
                aria-current={item.key === active ? 'page' : undefined}
                className={`flex min-h-11 items-center px-4 text-sm text-ink-3 transition-opacity hover:opacity-65 xl:px-6 font-semibold ${item.key === active ? 'underline decoration-2 underline-offset-[10px]' : ''} ${index > 0 ? 'border-l border-line-soft' : ''}`}
              >
                {tx(item.label)}
              </Link>
            ))}
          </nav>
          <Link
            href="#lista"
            className="shrink-0 rounded-full bg-brand-strong px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(0,134,255,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand-strong-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            {cta}
          </Link>
        </div>
        <Link
          href="#lista"
          className="flex min-h-11 items-center rounded-full bg-brand-strong px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-strong-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:px-5 sm:text-sm lg:hidden"
        >
          {cta}
        </Link>
      </div>
      {/* Celular: o mesmo menu em uma linha rolável (os itens não cabem lado a lado em 360 px). */}
      <div className="relative border-b border-line-soft lg:hidden">
      <nav ref={tabsRef} onScroll={updateEdges} aria-label={tx('Navegação principal')} className="scrollbar-hide flex overflow-x-auto px-2">
        {navigation.map((item) => item.key === 'contact' ? (
          <button key={item.key} type="button" onClick={() => setContactOpen(true)} className="flex min-h-11 shrink-0 items-center border-b-[3px] border-transparent px-3 text-sm font-semibold text-ink-3">
            {tx(item.label)}
          </button>
        ) : (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.key === active ? 'page' : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-[3px] px-3 text-sm text-ink-3 font-semibold ${item.key === active ? 'border-ink-3' : 'border-transparent'}`}
          >
            {tx(item.label)}
          </Link>
        ))}
      </nav>
      {edges.left ? (
        <button type="button" onClick={() => scrollTabs(-1)} aria-label={tx('Ver itens anteriores')} className="absolute inset-y-0 left-0 flex w-11 items-center justify-start bg-gradient-to-r from-white via-white/90 to-transparent pl-1.5 text-ink-3">
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
      ) : null}
      {edges.right ? (
        <button type="button" onClick={() => scrollTabs(1)} aria-label={tx('Ver mais itens')} className="absolute inset-y-0 right-0 flex w-11 items-center justify-end bg-gradient-to-l from-white via-white/90 to-transparent pr-1.5 text-ink-3">
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      ) : null}
      </div>
      <ContactModal open={contactOpen} onClose={() => setContactOpen(false)} />
    </header>
  );
}
