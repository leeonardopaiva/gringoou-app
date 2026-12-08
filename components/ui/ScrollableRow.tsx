'use client';

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type ScrollableRowProps = {
  children: ReactNode;
  /** Classes do container externo (posição, largura). */
  className?: string;
  /** Classes da faixa que rola (layout dos itens). */
  scrollerClassName?: string;
  /** Elemento da faixa: `nav` para menus. */
  scrollerAs?: 'div' | 'nav';
  /** Cor de partida do degradê atrás das setas (use a cor do fundo da página). */
  fadeClassName?: string;
} & Pick<HTMLAttributes<HTMLElement>, 'role' | 'aria-label'>;

/**
 * Faixa de itens (abas, menus) que rola com o dedo e mostra um botão de seta no lado em que ainda há item
 * escondido. Só aparece quando precisa. Usado no menu da landing no celular e nas abas do SubHeader (lista de
 * negócios, comunidade, marketplace, notícias e resultados de busca).
 */
export function ScrollableRow({ children, className, scrollerClassName, scrollerAs: Scroller = 'div', fadeClassName = 'from-surface via-surface/90', ...aria }: ScrollableRowProps) {
  const { tx } = useLanguage();
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    const el = ref.current;
    const observer = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(update) : null;
    if (el && observer) {
      observer.observe(el);
      Array.from(el.children).forEach((child) => observer.observe(child));
    }
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [update]);

  const scrollBy = (direction: 1 | -1) => ref.current?.scrollBy({ left: direction * 160, behavior: 'smooth' });

  return (
    <div className={cn('relative', className)}>
      <Scroller ref={ref as never} onScroll={update} {...aria} className={cn('scrollbar-hide flex overflow-x-auto', scrollerClassName)}>
        {children}
      </Scroller>
      {edges.left ? (
        <button type="button" onClick={() => scrollBy(-1)} aria-label={tx('Ver itens anteriores')} className={cn('absolute inset-y-0 left-0 flex w-11 items-center justify-start bg-gradient-to-r to-transparent pl-1.5 text-ink-3', fadeClassName)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
      ) : null}
      {edges.right ? (
        <button type="button" onClick={() => scrollBy(1)} aria-label={tx('Ver mais itens')} className={cn('absolute inset-y-0 right-0 flex w-11 items-center justify-end bg-gradient-to-l to-transparent pr-1.5 text-ink-3', fadeClassName)}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
