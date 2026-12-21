'use client';

import Image from 'next/image';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { CommunityMetrics } from './CommunityMetrics';
import { Highlight } from './blocks';
import { WaitlistForm } from './WaitlistForm';

function ActivityBadge({ kind }: { kind: 'member' | 'job' }) {
  const { tx } = useLanguage();
  const isMember = kind === 'member';
  return (
    <div className={`absolute z-10 flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-[#f7f8fb] px-2.5 py-1.5 shadow-[0_6px_12px_rgba(0,0,0,0.12)] transition-shadow duration-300 hover:shadow-[0_12px_24px_rgba(15,43,99,0.18)] motion-reduce:animate-none lg:gap-3 lg:px-4 lg:py-2.5 lg:shadow-[0_8px_14px_rgba(0,0,0,0.12)] ${isMember ? 'left-3 top-[30%] animate-[landing-float_4s_ease-in-out_infinite] lg:left-[-28px] lg:top-[56%]' : 'right-3 top-[44%] animate-[landing-float-alt_4.5s_ease-in-out_infinite] lg:bottom-8 lg:right-[-20px] lg:top-auto'}`}>
      <span className="flex size-7 items-center justify-center rounded-full border border-[#0f2b63] lg:size-9">
        <Image src={isMember ? '/landing/play.svg' : '/landing/briefcase.svg'} alt="" width={14} height={14} />
      </span>
      <p className="whitespace-nowrap text-[10px] text-[#0f2b63] lg:text-sm">
        <strong className={`font-extrabold ${isMember ? '' : 'underline'}`}>{isMember ? tx('Brasileiro') : tx('Contrata-se')}</strong>{' '}{isMember ? tx('entrou') : tx('cozinheira')}
      </p>
    </div>
  );
}

/**
 * Hero da landing.
 * - Desktop: título e formulário na coluna da esquerda (o cartão termina na base da foto), foto no centro,
 *   números à direita. A coluna da esquerda tem a largura do título (nowrap), e o cartão acompanha.
 * - Celular: a foto vira o fundo (com degradê no topo e na base), o título fica centralizado no alto e o
 *   formulário aparece sobre a parte de baixo da foto.
 * O título usa o mesmo estilo das outras páginas da landing (semibold, leading curto, marca-texto amarelo);
 * o tamanho acompanha a largura da tela até o mesmo teto (50 px) das páginas "Para empresas" e "A comunidade".
 */
export function LandingHero({ brazil = false }: { brazil?: boolean } = {}) {
  const { t, tx, language } = useLanguage();
  // Em inglês as linhas são mais longas: a fonte é um pouco menor para caber na coluna.
  const titleSize =
    language === 'en-US'
      ? 'text-[clamp(1.6rem,6.6vw,2.25rem)] lg:text-[clamp(1.75rem,2.9vw,2.6rem)]'
      : 'text-[clamp(1.75rem,8vw,2.25rem)] lg:text-[clamp(1.875rem,3.5vw,3.125rem)]';

  return (
    <main
      id="comunidade"
      className="relative isolate mx-auto grid w-full max-w-[1440px] px-5 pb-10 pt-8 sm:px-8 lg:grid-cols-[auto_minmax(220px,1fr)_auto] lg:gap-x-[clamp(1.25rem,2.4vw,2.5rem)] lg:px-12 lg:pb-8 lg:pt-8 xl:px-16"
    >
      <section className="relative z-10 flex flex-col items-center text-center lg:min-h-[520px] lg:items-stretch lg:text-left">
        <h1 className={`font-semibold leading-[1.1] tracking-normal text-ink-3 lg:whitespace-nowrap ${titleSize}`}>
          <span className="block"><span className="text-brand-strong">{t('landing.hero.1a')}</span> {t('landing.hero.1b')}</span>
          <span className="block">{t('landing.hero.2')}</span>
          <span className="block"><Highlight>{t('landing.hero.3')}</Highlight></span>
        </h1>

        {/* No celular o espaço abaixo do título deixa o rosto da foto aparecer antes do formulário. */}
        <div className="mt-[270px] w-full max-w-[420px] self-center lg:mt-5 lg:max-w-none lg:flex-1 lg:self-stretch">
          <WaitlistForm fillHeight brazil={brazil} />
        </div>
      </section>

      <section className="absolute inset-x-0 top-[5.5rem] -z-10 h-[600px] lg:relative lg:inset-auto lg:top-auto lg:z-0 lg:h-auto lg:w-full">
        <div className="relative h-full w-full overflow-hidden [-webkit-mask-image:linear-gradient(to_bottom,transparent_0%,#000_24%,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_bottom,transparent_0%,#000_24%,#000_58%,transparent_100%)] lg:rounded-[60px] lg:[-webkit-mask-image:none] lg:[mask-image:none]">
          <Image src="/landing/hero.jpg" alt={tx('Brasileira usando a comunidade Gringoou pelo celular')} fill priority className="object-cover object-center" sizes="(max-width: 1024px) 100vw, 40vw" />
        </div>
        <ActivityBadge kind="member" />
        <ActivityBadge kind="job" />
      </section>

      <CommunityMetrics brazil={brazil} />
    </main>
  );
}
