'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { buttonClassName } from '@/components/ui/Button';
import { useLanguage } from '@/components/i18n/LanguageProvider';

/**
 * Blocos das páginas públicas "A comunidade" e "Para empresas" (e do styleguide). Todos recebem o texto já
 * traduzido (use `tx()` ao montar a página) e usam só tokens do tema.
 */

/** Marca-texto amarelo sob uma palavra do título. */
export const Highlight = ({ children }: { children: ReactNode }) => (
  <span className="bg-[linear-gradient(to_top,var(--color-secondary)_0,var(--color-secondary)_30%,transparent_30%)]">{children}</span>
);

/** Botão pílula de chamada para ação (CTA). Rola até o formulário da própria página. */
export function CtaLink({ href = '#lista', children, className, fullWidthOnMobile = true }: { href?: string; children: ReactNode; className?: string; fullWidthOnMobile?: boolean }) {
  return (
    <Link
      href={href}
      className={buttonClassName(
        'strong',
        'xl',
        cn('box-border h-auto min-h-14 px-5 py-3 text-center text-[15px] font-semibold leading-[1.35] tracking-normal sm:px-8', fullWidthOnMobile && 'w-full sm:w-auto', className),
      )}
    >
      {children}
    </Link>
  );
}

export const Eyebrow = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn('text-xs font-bold leading-normal tracking-[0.12em] text-brand-strong sm:text-[13px]', className)}>{children}</p>
);

// Hífen que não quebra linha (evita "conecte-/se" em telas estreitas).
const noBreakHyphen = (text: string) => text.replace(/(\p{L})-(\p{L})/gu, '$1‑$2');

export const SectionTitle = ({ children, className, as: Tag = 'h2' }: { children: ReactNode; className?: string; as?: 'h1' | 'h2' }) => (
  <Tag className={cn('text-balance text-[28px] leading-[1.14] tracking-normal text-ink-3 lg:text-[42px] font-semibold', className)}>{children}</Tag>
);

export const SectionLead = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn('text-pretty text-base leading-[1.65] text-ink-5 lg:text-lg', className)}>{children}</p>
);

/** Faixa amarela de texto em caixa alta, sempre em uma linha. */
export const TextBand = ({ children }: { children: ReactNode }) => (
  <p className="bg-secondary px-5 py-4 text-center text-sm font-semibold leading-[1.4] tracking-normal text-on-accent sm:py-[22px] sm:text-base">
    {children}
  </p>
);

/** Largura e espaçamento padrão das seções. */
export const SectionShell = ({ children, className, innerClassName, id }: { children: ReactNode; className?: string; innerClassName?: string; id?: string }) => (
  <section id={id} className={className}>
    <div className={cn('mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-[104px] xl:px-[120px]', innerClassName)}>{children}</div>
  </section>
);

/** Foto com cantos arredondados. O fundo neutro aparece enquanto a imagem carrega (ou se o arquivo faltar). */
export function LandingImage({ src, alt, className, sizes, priority = false, objectPosition = '50% 50%' }: { src: string; alt: string; className?: string; sizes: string; priority?: boolean; objectPosition?: string }) {
  return (
    <div className={cn('relative w-full overflow-hidden bg-wash-6', className)}>
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" style={{ objectPosition }} />
    </div>
  );
}

export type BenefitData = { icon: LucideIcon; title: string; text: string };

const IconCircle = ({ icon: Icon, size }: { icon: LucideIcon; size: 'md' | 'lg' }) => (
  <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-strong', size === 'lg' ? 'size-14' : 'size-[52px]')}>
    <Icon size={size === 'lg' ? 24 : 22} aria-hidden="true" />
  </span>
);

/** Lista de benefícios: ícone redondo ao lado de título e texto, separados por linha. */
export const BenefitList = ({ items }: { items: BenefitData[] }) => (
  <ul className="m-0 list-none p-0">
    {items.map((item) => (
      <li key={item.title} className="flex gap-[18px] border-b border-line-soft py-6">
        <IconCircle icon={item.icon} size="md" />
        <div className="flex flex-col gap-2">
          <h3 className="text-[17px] font-semibold leading-[1.35] tracking-normal text-ink-3 lg:text-[19px]">{item.title}</h3>
          <p className="text-base leading-[1.65] text-ink-5 lg:text-[15px]">{item.text}</p>
        </div>
      </li>
    ))}
  </ul>
);

/** Cartões de benefício (ícone, título e texto) em grade de 1 coluna no celular e 4 no desktop. */
export const BenefitCards = ({ items, columns = 'lg:grid-cols-4' }: { items: BenefitData[]; columns?: 'lg:grid-cols-3' | 'lg:grid-cols-4' }) => (
  <ul className={cn('m-0 grid w-full list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:gap-6', columns)}>
    {items.map((item) => (
      <li key={item.title} className="flex flex-col gap-3.5 rounded-[28px] bg-surface p-6 shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)] lg:p-7">
        <IconCircle icon={item.icon} size="lg" />
        <h3 className="mt-1.5 text-lg font-semibold leading-[1.35] tracking-normal text-ink-3">{item.title}</h3>
        <p className="text-base leading-[1.65] text-ink-5 lg:text-[15px]">{item.text}</p>
      </li>
    ))}
  </ul>
);

export type StepData = { title: string; text: string };

/** Passos em colunas, com número grande no topo (variante "A comunidade"). */
export const StepColumns = ({ steps }: { steps: StepData[] }) => (
  <ol className="m-0 grid w-full list-none grid-cols-1 gap-8 p-0 lg:grid-cols-3">
    {steps.map((step, index) => (
      <li key={step.title} className="flex flex-col gap-3.5 border-t-[3px] border-ink-3 pt-6">
        <span className="text-[56px] font-extrabold leading-none tracking-[-0.05em] text-brand-strong lg:text-[72px]">{index + 1}</span>
        <h3 className="text-[19px] font-semibold leading-[1.35] tracking-normal text-ink-3 lg:text-[21px]">{noBreakHyphen(step.title)}</h3>
        <p className="text-base leading-[1.65] text-ink-5 lg:text-[15px]">{step.text}</p>
      </li>
    ))}
  </ol>
);

/** Passos em cartões empilhados, com número em círculo (variante "Para empresas"). */
export const StepCards = ({ steps }: { steps: StepData[] }) => (
  <ol className="m-0 flex list-none flex-col gap-4 p-0">
    {steps.map((step, index) => (
      <li key={step.title} className="flex gap-4 rounded-[28px] bg-wash-2 p-5 lg:gap-6 lg:p-8">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-ink-3 text-lg font-extrabold text-white">{index + 1}</span>
        <div className="flex flex-col gap-2">
          <h3 className="pt-[11px] text-lg font-semibold leading-[1.35] tracking-normal text-ink-3 lg:text-xl">{noBreakHyphen(step.title)}</h3>
          <p className="text-base leading-[1.65] text-ink-5 lg:text-[15px]">{step.text}</p>
        </div>
      </li>
    ))}
  </ol>
);

/** Número em destaque (ex.: "+5 milhões") com legenda em caixa alta. */
export function StatNumber({ value, suffix, label, plus = true, size = 'text-[96px] lg:text-[144px]' }: { value: string; suffix?: string; label: string; plus?: boolean; size?: string }) {
  return (
    <p className="m-0 flex flex-col items-center gap-3.5 text-center">
      <strong className={cn('whitespace-nowrap font-extrabold leading-none tracking-[-0.045em] text-ink-3', size)}>
        {plus ? <span className="text-[0.6em] text-brand-500">+</span> : null}
        {value}
        {suffix ? <span className="ml-[0.12em] inline-block text-[0.4em] tracking-[-0.02em]"> {suffix}</span> : null}
      </strong>
      <span className="max-w-[260px] text-balance text-[13px] font-semibold uppercase leading-[1.6] tracking-[0.03em] text-slate-500">{label}</span>
    </p>
  );
}

/** Frase de impacto com marca-texto amarelo. */
export const PullQuote = ({ children }: { children: ReactNode }) => (
  <blockquote className="m-0 max-w-[880px] text-balance text-center text-[22px] font-semibold leading-[1.45] tracking-normal text-ink-3 lg:text-[32px]">
    <Highlight>{children}</Highlight>
  </blockquote>
);

export type FaqData = { question: string; answer: string };

/** Perguntas frequentes com <details>/<summary> nativo (teclado e leitor de tela de graça). */
export const FaqList = ({ items, label }: { items: FaqData[]; label: string }) => (
  <section aria-label={label} className="bg-surface">
    <div className="mx-auto flex w-full max-w-[840px] flex-col gap-4 px-5 py-12 sm:px-8 lg:py-24">
      {items.map((item, index) => (
        <details
          key={item.question}
          open={index === 0}
          className="group rounded-3xl bg-surface px-5 shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)] lg:px-7"
        >
          <summary className="flex min-h-[72px] cursor-pointer list-none items-center justify-between gap-4 rounded-3xl text-base font-semibold leading-[1.4] tracking-normal text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 lg:min-h-[76px] lg:text-[17px] [&::-webkit-details-marker]:hidden">
            <span className="py-3">{item.question}</span>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-strong">
              <ChevronDown size={18} aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </span>
          </summary>
          <p className="pb-6 text-base leading-[1.7] text-ink-5 lg:text-[15px]">{item.answer}</p>
        </details>
      ))}
    </div>
  </section>
);

/** Foto grande com bloco azul-marinho de chamada (texto + CTA) logo abaixo. */
export function ImageCallout({ image, title, text, cta }: { image: { src: string; alt: string; objectPosition?: string }; title: string; text: string; cta: string }) {
  return (
    <section className="mx-auto w-full max-w-[1440px] px-3 pt-12 sm:px-8 lg:px-12 lg:pt-24 xl:px-[120px]">
      <div className="overflow-hidden rounded-[32px] lg:rounded-[44px]">
        <LandingImage src={image.src} alt={image.alt} objectPosition={image.objectPosition} sizes="(max-width: 1440px) 100vw, 1200px" className="h-[200px] sm:h-[320px] lg:h-[568px]" />
        <div className="flex flex-col items-center gap-5 bg-navy px-6 py-10 text-center lg:px-40 lg:py-[72px]">
          <h2 className="max-w-[760px] text-balance text-[28px] font-semibold leading-[1.14] tracking-normal text-white lg:text-[42px]">{title}</h2>
          <p className="max-w-[720px] text-pretty text-base leading-[1.65] text-white/85 lg:text-lg">{text}</p>
          <CtaLink className="mt-2">{cta}</CtaLink>
        </div>
      </div>
    </section>
  );
}

/** Variante com a foto atrás e o bloco azul sobrepondo a base dela (página "Para empresas"). */
export function ImageOverlapCallout({ image, title, text, cta, eyebrow, children }: { image: { src: string; alt: string; objectPosition?: string }; title: string; text: string; cta?: string; eyebrow?: string; children?: ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-[1440px] px-3 pt-12 sm:px-8 lg:px-12 lg:pt-24 xl:px-[120px]">
      <LandingImage src={image.src} alt={image.alt} objectPosition={image.objectPosition} sizes="(max-width: 1440px) 100vw, 1200px" className="h-[240px] rounded-[28px] sm:h-[360px] lg:h-[640px] lg:rounded-[44px]" />
      <div className="relative mx-2 -mt-8 flex max-w-[920px] flex-col items-center gap-5 rounded-[32px] bg-navy px-6 py-10 text-center lg:mx-auto lg:-mt-[150px] lg:rounded-[44px] lg:px-[72px] lg:py-16">
        {eyebrow ? <Eyebrow className="text-white/85">{eyebrow}</Eyebrow> : null}
        <h2 className="max-w-[760px] text-balance text-[28px] font-semibold leading-[1.14] tracking-normal text-white lg:text-[42px]">{title}</h2>
        <p className="max-w-[680px] text-pretty text-base leading-[1.65] text-white/85 lg:text-lg">{text}</p>
        {children}
        {cta ? <CtaLink className="mt-2">{cta}</CtaLink> : null}
      </div>
    </section>
  );
}

/** Seção que envolve o formulário de lista de espera. */
export const FormSection = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto w-full max-w-[1440px] px-5 pb-14 pt-12 sm:px-8 lg:px-12 lg:py-24 xl:px-[120px]">{children}</div>
);

/** Bloco de números da diáspora com texto de apoio e a nota que a diferencia dos usuários da plataforma. */
export function DiasporaNumbers({ title, lead, stats, support, quote, note }: { title: string; lead: string; stats: Array<{ value: string; suffix?: string; label: string }>; support: string; quote: string; note: string }) {
  const { tx } = useLanguage();
  return (
    <SectionShell innerClassName="flex flex-col items-center gap-10 lg:gap-14">
      <div className="flex flex-col items-center gap-4 text-center">
        <SectionTitle className="max-w-[760px]">{title}</SectionTitle>
        <SectionLead className="max-w-[680px]">{lead}</SectionLead>
      </div>
      <div className="flex flex-col items-center gap-10 lg:flex-row lg:items-start lg:justify-center lg:gap-[120px]" role="group" aria-label={tx('Números da comunidade brasileira no exterior')}>
        {stats.map((stat) => (
          <StatNumber key={stat.label} {...stat} />
        ))}
      </div>
      <p className="max-w-[640px] text-balance text-center text-base leading-[1.65] text-ink-5">{support}</p>
      <PullQuote>{quote}</PullQuote>
      <p className="text-balance text-center text-xs leading-[1.6] text-slate-500">{note}</p>
    </SectionShell>
  );
}
