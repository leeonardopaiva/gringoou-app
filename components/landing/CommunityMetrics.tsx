'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { LANDING_SIGNIN_LINK_ENABLED } from '@/lib/landing-config';

const circularLabel = 'REDE SOCIAL • IMIGRANTE • BRASILEIRO • ';
// Circunferência do círculo do texto (raio 58); o espaço final entre o fim e o começo é ajustado pelo textLength.
const SEAL_LENGTH = (2 * Math.PI * 58).toFixed(1);

function CommunitySeal() {
  return (
    <span className="relative block size-[120px] shrink-0 xl:size-[130px]" aria-hidden="true">
      <svg viewBox="0 0 150 150" className="absolute inset-0 size-full animate-[landing-spin_22s_linear_infinite] motion-reduce:animate-none">
        <defs>
          <path id="seal-circle" d="M 75,75 m -58,0 a 58,58 0 1,1 116,0 a 58,58 0 1,1 -116,0" />
        </defs>
        {/* textLength distribui as letras de forma uniforme ao redor de todo o círculo. */}
        <text fontSize="11" fontWeight="800" fill="#0f2b63" fontFamily="inherit">
          <textPath href="#seal-circle" textLength={SEAL_LENGTH} lengthAdjust="spacing">{circularLabel}</textPath>
        </text>
      </svg>
      <span className="absolute inset-0 m-auto flex size-[46px] items-center justify-center rounded-full bg-[#0f2b63] shadow-[0_8px_20px_rgba(15,43,99,0.2)] transition-transform duration-300 group-hover:scale-110">
        <Image src="/landing/arrow-right.svg" alt="" width={24} height={24} />
      </span>
    </span>
  );
}

/** Número em destaque: "+" e número em azul de marca, texto à direita alinhado ao centro do número. */
export function Metric({ value, size, children }: { value: string; size: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 xl:gap-4">
      <p className={`flex shrink-0 items-start font-semibold leading-[0.85] tracking-normal text-brand-700 ${size}`}>
        <span className="mr-0.5 mt-[0.04em] text-[0.38em] leading-none">+</span>
        <span>{value}</span>
      </p>
      <p className="text-[clamp(1rem,1.5vw,1.375rem)] font-medium leading-[1.12] tracking-normal text-ink-3">{children}</p>
    </div>
  );
}

export function CommunityMetrics({ brazil = false }: { brazil?: boolean } = {}) {
  const { tx } = useLanguage();
  return (
    <aside className="hidden lg:flex lg:flex-col lg:items-start lg:justify-between lg:gap-4 lg:py-2">
      <div className="flex flex-1 flex-col justify-evenly gap-8">
        <Metric value="5" size="text-[clamp(4.5rem,7vw,6.5rem)]">
          {tx('milhões de')}<br /><span className="text-brand-strong">{tx('brasileiros')}</span><br />{tx('pelo mundo.')}
        </Metric>
        {brazil ? (
          <Metric value="500" size="text-[clamp(3.75rem,5.8vw,5.5rem)]">
            {tx('mil empresas')}<br /><span className="text-brand-strong">{tx('brasileiras')}</span><br />{tx('pelo mundo.')}
          </Metric>
        ) : (
          <Metric value="130" size="text-[clamp(3.75rem,5.8vw,5.5rem)]">
            {tx('Países')}<br />{tx('conectados.')}
          </Metric>
        )}
      </div>
      <div className="flex items-center gap-3">
      {LANDING_SIGNIN_LINK_ENABLED ? (
        <a href="/login" aria-label={tx('Fazer parte da rede social Gringoou')} className="group hidden rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500 lg:block">
          <CommunitySeal />
        </a>
      ) : (
        <div role="img" aria-label={tx('Fazer parte da rede social Gringoou')} className="hidden rounded-full lg:block">
          <CommunitySeal />
        </div>
      )}
        <p className="max-w-[130px] text-xs font-bold leading-snug text-ink-3">{tx('A comunidade brasileira pelo mundo.')}</p>
      </div>
    </aside>
  );
}
