'use client';

import Image from 'next/image';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { LANDING_SIGNIN_LINK_ENABLED } from '@/lib/landing-config';

const circularLabel = 'REDE SOCIAL • IMIGRANTE • BRASILEIRO • ';
// Circunferência do círculo do texto (raio 58); o espaço final entre o fim e o começo é ajustado pelo textLength.
const SEAL_LENGTH = (2 * Math.PI * 58).toFixed(1);

function CommunitySeal() {
  return (
    <span className="relative block size-[150px] shrink-0" aria-hidden="true">
      <svg viewBox="0 0 150 150" className="absolute inset-0 size-full animate-[landing-spin_22s_linear_infinite] motion-reduce:animate-none">
        <defs>
          <path id="seal-circle" d="M 75,75 m -58,0 a 58,58 0 1,1 116,0 a 58,58 0 1,1 -116,0" />
        </defs>
        {/* textLength distribui as letras de forma uniforme ao redor de todo o círculo. */}
        <text fontSize="11" fontWeight="800" fill="#0f2b63" fontFamily="inherit">
          <textPath href="#seal-circle" textLength={SEAL_LENGTH} lengthAdjust="spacing">{circularLabel}</textPath>
        </text>
      </svg>
      <span className="absolute inset-0 m-auto flex size-[54px] items-center justify-center rounded-full bg-[#0f2b63] shadow-[0_8px_20px_rgba(15,43,99,0.2)] transition-transform duration-300 group-hover:scale-110">
        <Image src="/landing/arrow-right.svg" alt="" width={28} height={28} />
      </span>
    </span>
  );
}

export function CommunityMetrics() {
  const { tx } = useLanguage();
  return (
    <aside className="hidden items-end justify-between gap-8 lg:flex lg:h-auto lg:flex-col lg:items-start lg:py-8">
      <div className="flex gap-8 lg:flex-col lg:gap-16">
        <div>
          <strong className="block text-5xl font-extrabold tracking-[-0.04em] text-[#0f2b63] sm:text-7xl lg:text-[100px] lg:leading-[0.78]">+5 M</strong>
          <span className="mt-3 block text-[10px] font-bold uppercase leading-4 tracking-wide text-[#6b7a9e]">{tx('Brasileiros')}<br />{tx('pelo mundo')}</span>
        </div>
        <div>
          <strong className="block text-5xl font-extrabold tracking-[-0.04em] text-[#0f2b63] sm:text-7xl lg:text-[100px] lg:leading-[0.78]">
            <span className="ml-1 text-[0.6em] text-brand-500"> +</span> 130
          </strong>
          <span className="mt-3 block text-[10px] font-bold uppercase leading-4 tracking-wide text-[#6b7a9e]">{tx('Países com')} <br />{tx('brasileiros conectados')}</span>
        </div>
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
