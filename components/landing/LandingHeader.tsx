'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ScrollableRow } from '@/components/ui/ScrollableRow';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { cn } from '@/lib/cn';
import { BRAZIL_BUSINESS_PATH } from '@/lib/brazil-landing';

export type LandingNavKey = 'home' | 'community' | 'business' | 'contact';

const navigation: Array<{ key: LandingNavKey; label: string; href: string }> = [
  { key: 'home', label: 'Para você', href: '/' },
  { key: 'community', label: 'A comunidade', href: '/landing/community' },
  { key: 'business', label: 'Para empresas', href: '/landing/for-business' },
  { key: 'contact', label: 'Fale conosco', href: '/landing/contact' },
];

/** Cabeçalho da landing e das páginas públicas. `active` marca o item da página atual (aria-current). */
/** Texto do menu que reserva a largura do negrito: o item ativo (semibold) não muda a largura do menu nem desloca os vizinhos. */
function NavLabel({ active, children }: { active: boolean; children: string }) {
  return (
    <span className="inline-grid">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-semibold">{children}</span>
      <span className={cn('col-start-1 row-start-1', active && 'font-semibold')}>{children}</span>
    </span>
  );
}

export function LandingHeader({ active = 'home', brazil = false }: { active?: LandingNavKey; brazil?: boolean }) {
  const { tx } = useLanguage();
  const items = brazil ? navigation.map((item) => (item.key === 'business' ? { ...item, href: BRAZIL_BUSINESS_PATH } : item)) : navigation;
  const cta = tx('Entre na comunidade');
  return (
    <header id="topo" className="mx-auto w-full max-w-[1440px]">
      <div className={cn('flex items-center justify-between gap-3 px-5 py-4 sm:gap-5 sm:px-8 sm:py-5 lg:px-12 xl:px-16')}>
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
            {items.map((item, index) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={item.key === active ? 'page' : undefined}
                className={`flex min-h-11 items-center px-4 text-sm text-ink-3 transition-opacity hover:opacity-65 xl:px-6 ${item.key === active ? 'font-semibold underline decoration-2 underline-offset-[10px]' : ''} ${index > 0 ? 'border-l border-line-soft' : ''}`}
              >
                <NavLabel active={item.key === active}>{tx(item.label)}</NavLabel>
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
      <ScrollableRow scrollerAs="nav" aria-label={tx('Navegação principal')} className="border-b border-line-soft lg:hidden" scrollerClassName="px-2" fadeClassName="from-white via-white/90">
        {items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.key === active ? 'page' : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-[3px] px-3 text-sm text-ink-3 ${item.key === active ? 'border-ink-3 font-semibold' : 'border-transparent'}`}
          >
            <NavLabel active={item.key === active}>{tx(item.label)}</NavLabel>
          </Link>
        ))}
      </ScrollableRow>
    </header>
  );
}
