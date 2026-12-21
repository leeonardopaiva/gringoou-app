'use client';

import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, LoaderCircle, Mail, Megaphone, MessageSquare, Newspaper, Phone, CircleHelp, Handshake, type LucideIcon } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { FieldError, FieldLabel } from '@/components/ui/FormField';
import { cn } from '@/lib/cn';
import { COUNTRY_CALLING_CODE_OPTIONS } from '@/lib/country-calling-codes';
import { CONTACT_EMAIL } from '@/lib/contact';
import { LandingShell } from './LandingShell';
import { SectionLead, SectionShell, SectionTitle } from './blocks';
import { useContactForm } from './useContactForm';
import { isValidBrazilPhone, maskBrazilPhone, maskEmail, maskPersonName } from '@/lib/input-masks';
import { BRAZIL_COUNTRY_NAME } from '@/lib/brazil-landing';

const WHATSAPP_DISPLAY = '+1 (475) 263-0909';
// Mensagem pré-preenchida (sempre em português: quem lê é o time comercial) para identificar que o contato veio do site.
const WHATSAPP_MESSAGE = 'Olá! Vim pelo site do Gringoou (página Fale conosco) e gostaria de falar com o time comercial.';
const WHATSAPP_LINK = `https://wa.me/14752630909?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

const SUBJECTS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: CircleHelp, title: 'Atendimento e suporte', text: 'Precisa de ajuda ou tem dúvidas sobre o Gringoou? Conte com nossa equipe para orientar você.' },
  { icon: Megaphone, title: 'Empresas e publicidade', text: 'Conheça as possibilidades de divulgar seu negócio, fortalecer sua marca e alcançar brasileiros no exterior.' },
  { icon: Handshake, title: 'Parcerias e novos negócios', text: 'Vamos construir juntos novas oportunidades e iniciativas que fortaleçam a comunidade brasileira pelo mundo.' },
  { icon: MessageSquare, title: 'Sugestões e feedbacks', text: 'Sua experiência importa. Compartilhe suas ideias e ajude a construir uma comunidade cada vez melhor.' },
  { icon: Newspaper, title: 'Imprensa e comunicação', text: 'Entre em contato para entrevistas, matérias, informações institucionais e oportunidades de mídia.' },
];

/*
 * Cores só desta página (tokens contact-lime*): verde-limão com texto azul-marinho (12,9:1) nos botões e na faixa,
 * limão claro nos círculos de ícone e azul-marinho nos blocos escuros. Cabeçalho e rodapé seguem o padrão da landing.
 */
const limeButton = (extra?: string, ring: 'navy' | 'white' = 'navy') =>
  cn(
    'inline-flex min-h-14 items-center justify-center rounded-full bg-contact-lime px-5 py-3 text-center text-[15px] font-semibold leading-[1.35] text-on-accent transition-colors duration-200 hover:bg-contact-lime-hover focus-visible:outline-[3px] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:px-8',
    ring === 'navy' ? 'focus-visible:outline-navy' : 'focus-visible:outline-white',
    extra,
  );

const fieldClass = (invalid: boolean, extra?: string) =>
  cn(
    'box-border h-12 w-full min-w-0 rounded-2xl border-[1.5px] bg-surface px-4 text-base text-ink-3 outline-none transition-[border-color,box-shadow] placeholder:text-ink-7 @md:text-[15px] focus:ring-4 focus:ring-contact-lime',
    invalid ? 'border-red-700 focus:border-red-700' : 'border-line-soft focus:border-navy',
    extra,
  );

const Eyebrow = ({ children }: { children: ReactNode }) => <p className="text-xs font-bold leading-normal tracking-[0.12em] text-navy sm:text-[13px]">{children}</p>;

const LimeMark = ({ children }: { children: ReactNode }) => (
  <span className="bg-[linear-gradient(to_top,var(--color-contact-lime)_0,var(--color-contact-lime)_38%,transparent_38%)]">{children}</span>
);

const IconBadge = ({ icon: Icon, className, size = 22 }: { icon: LucideIcon; className: string; size?: number }) => (
  <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-contact-lime-soft text-navy', className)}><Icon size={size} aria-hidden="true" /></span>
);

const card = 'rounded-[28px] bg-surface shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)]';

/** Ilustração do hero: globo com órbita pontilhada e dois balões de conversa (decorativa). */
function ContactArt() {
  return (
    <div aria-hidden="true" className="relative aspect-[4/3] w-full overflow-hidden rounded-[32px] bg-navy lg:aspect-auto lg:h-full lg:min-h-[420px] lg:rounded-r-none">
      <svg viewBox="0 0 400 300" className="absolute inset-0 size-full" fill="none">
        <circle cx="200" cy="150" r="104" stroke="white" strokeOpacity=".25" strokeWidth="1.5" />
        <ellipse cx="200" cy="150" rx="46" ry="104" stroke="white" strokeOpacity=".2" strokeWidth="1.5" />
        <ellipse cx="200" cy="150" rx="104" ry="40" stroke="white" strokeOpacity=".2" strokeWidth="1.5" />
        <path d="M200 46v208" stroke="white" strokeOpacity=".2" strokeWidth="1.5" />
        <ellipse cx="200" cy="150" rx="128" ry="86" stroke="var(--color-contact-lime)" strokeWidth="2" strokeDasharray="2 7" strokeLinecap="round" transform="rotate(-20 200 150)" />
        <circle cx="297" cy="108" r="8" fill="var(--color-contact-lime)" />
        <circle cx="118" cy="190" r="8" fill="var(--color-contact-lime)" />
        <circle cx="270" cy="216" r="8" fill="var(--color-contact-lime)" />
        <rect x="46" y="52" width="104" height="52" rx="16" fill="white" />
        <rect x="62" y="68" width="60" height="8" rx="4" fill="var(--color-navy)" />
        <rect x="62" y="84" width="38" height="8" rx="4" fill="var(--color-wash-6)" />
        <rect x="230" y="236" width="124" height="46" rx="18" fill="var(--color-contact-lime-soft)" />
        <circle cx="266" cy="259" r="5" fill="var(--color-navy)" />
        <circle cx="292" cy="259" r="5" fill="var(--color-navy)" />
        <circle cx="318" cy="259" r="5" fill="var(--color-navy)" />
      </svg>
    </div>
  );
}

function Channel({ icon: Icon, title, text, value, href, cta, external = false }: { icon: LucideIcon; title: string; text: string; value: string; href: string; cta: string; external?: boolean }) {
  const linkProps = external ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return (
    <article className={`${card} flex flex-col gap-3.5 p-7`}>
      <div className="flex items-center gap-3.5">
        <IconBadge icon={Icon} className="size-[52px]" />
        <h3 className="text-xl font-semibold text-ink-3">{title}</h3>
      </div>
      <p className="text-[15px] leading-[1.65] text-ink-5">{text}</p>
      <a href={href} {...linkProps} className="flex min-h-11 items-center break-all text-[22px] font-semibold text-ink-3">{value}</a>
      <a href={href} {...linkProps} className={limeButton('w-full')}>{cta}</a>
    </article>
  );
}

/** Página "Fale conosco" (/landing/contact), pública. Usa o mesmo captcha e o mesmo endpoint (/api/contact) do antigo modal. */
export function ContactPage({ brazil = false }: { brazil?: boolean } = {}) {
  const { tx } = useLanguage();
  const id = useId().replace(/:/g, '');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState(brazil ? BRAZIL_COUNTRY_NAME : '');
  const [subject, setSubject] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const compose = (message: string) => [`Assunto: ${subject}`, `País: ${country}`, phone.trim() ? `Telefone: ${phone.trim()}` : null, '', message].filter((line) => line !== null).join('\n');
  const { values, set, errors, formError, status, captcha, submit, reset } = useContactForm(compose);
  const sending = status === 'sending';
  // Máscara e conferência do telefone brasileiro quando o país escolhido é o Brasil (telefone continua opcional).
  const brazilPhone = brazil && country === BRAZIL_COUNTRY_NAME;
  const phoneInvalid = brazilPhone && Boolean(phone.trim()) && !isValidBrazilPhone(phone.trim());
  const extraOk = Boolean(country && subject && agreed && !phoneInvalid);
  const required = tx('Por favor, preencha este campo.');

  const field = (label: string, htmlFor: string, children: ReactNode, error?: string) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {error ? <FieldError>{error}</FieldError> : null}
    </div>
  );

  return (
    <LandingShell active="contact" brazil={brazil}>
      <main>
        <section className="mx-auto grid w-full max-w-[1440px] items-stretch lg:grid-cols-2">
          <div className="flex flex-col items-center gap-5 px-5 pb-10 pt-8 text-center lg:items-start lg:px-12 lg:py-14 lg:pl-[120px] lg:pr-16 lg:text-left">
            <Eyebrow>{tx('FALE CONOSCO')}</Eyebrow>
            <SectionTitle as="h1" className="text-[36px] leading-[1.1] lg:text-[50px]">
              {tx('Grandes conexões começam com')} <LimeMark>{tx('uma conversa.')}</LimeMark>
            </SectionTitle>
            <SectionLead className="max-w-[560px]">{tx('Tem alguma dúvida, sugestão, oportunidade de negócio ou quer conhecer melhor o Gringoou? Nossa equipe está aqui para conversar com você.')}</SectionLead>
            <a href="#contato" className={limeButton('w-full sm:w-auto')}>{tx('Entre em contato')}</a>
            <p className="text-sm leading-[1.6] text-ink-6">{tx('Conectando pessoas, negócios e oportunidades pelo mundo.')}</p>
          </div>
          <div className="px-5 pb-8 lg:px-0 lg:py-12"><ContactArt /></div>
        </section>

        <p className="bg-contact-lime px-5 py-4 text-center text-sm font-semibold leading-[1.4] text-on-accent sm:py-[22px] sm:text-base">{tx('A primeira rede social do imigrante brasileiro.')}</p>

        <SectionShell id="contato" className="scroll-mt-8" innerClassName="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-16">
          <div className="flex flex-col gap-5">
            <SectionTitle className="lg:text-[34px]">{tx('Estamos mais perto do que você imagina.')}</SectionTitle>
            <SectionLead>{tx('Escolha o melhor canal para conversar com nossa equipe.')}</SectionLead>
            <Channel icon={Phone} title={tx('WhatsApp')} text={tx('Converse diretamente com nossa equipe.')} value={WHATSAPP_DISPLAY} href={WHATSAPP_LINK} cta={tx('Enviar mensagem')} external />
            <Channel icon={Mail} title={tx('E-mail')} text={tx('Envie suas dúvidas, sugestões ou propostas.')} value={CONTACT_EMAIL} href={`mailto:${CONTACT_EMAIL}`} cta={tx('Enviar e-mail')} />
          </div>

          <div className="flex flex-col gap-5">
            <SectionTitle className="lg:text-[34px]">{tx('Vamos conversar?')}</SectionTitle>
            <SectionLead>{tx('Preencha os campos abaixo e conte como podemos ajudar você.')}</SectionLead>
            <div className={`${card} @container p-6 sm:p-10`}>
              {status === 'success' ? (
                <div role="status" className="flex flex-col items-center gap-4 py-6 text-center">
                  <IconBadge icon={Check} size={32} className="size-[72px]" />
                  <h3 className="text-[30px] font-semibold leading-[1.2] text-ink-3">{tx('Mensagem recebida!')}</h3>
                  <p className="max-w-[440px] text-balance text-base leading-[1.65] text-ink-5">{tx('Obrigado por entrar em contato com o Gringoou. Nossa equipe recebeu sua mensagem e retornará assim que possível.')}</p>
                  <Link href="/" onClick={reset} className={limeButton('mt-2 w-full')}>{tx('Voltar para o início')}</Link>
                </div>
              ) : (
                <form onSubmit={(event) => { setSubmitted(true); void submit(event, extraOk); }} noValidate className="flex flex-col gap-[18px]" aria-busy={sending}>
                  <h3 className="mb-1 text-[26px] font-semibold leading-[1.25] text-ink-3">{tx('Envie sua mensagem')}</h3>
                  {field(`${tx('Nome completo')} *`, `${id}-name`, <input id={`${id}-name`} type="text" autoComplete="name" value={values.name} disabled={sending} onChange={(event) => set('name', brazil ? maskPersonName(event.target.value) : event.target.value)} aria-invalid={Boolean(errors.name)} className={fieldClass(Boolean(errors.name))} />, errors.name ? tx('Informe seu nome.') : undefined)}
                  {field(`${tx('E-mail')} *`, `${id}-email`, <input id={`${id}-email`} type="email" autoComplete="email" value={values.email} disabled={sending} onChange={(event) => set('email', brazil ? maskEmail(event.target.value) : event.target.value)} aria-invalid={Boolean(errors.email)} className={fieldClass(Boolean(errors.email))} />, errors.email ? tx('Digite um e-mail válido.') : undefined)}
                  <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2">
                    {field(tx('Telefone'), `${id}-phone`, <input id={`${id}-phone`} type="tel" autoComplete="tel" value={phone} maxLength={30} disabled={sending} onChange={(event) => setPhone(brazilPhone ? maskBrazilPhone(event.target.value) : event.target.value)} aria-invalid={submitted && phoneInvalid} className={fieldClass(submitted && phoneInvalid)} />, submitted && phoneInvalid ? tx('Informe um telefone válido, com DDD.') : undefined)}
                    {field(`${tx('País de residência')} *`, `${id}-country`,
                      <select id={`${id}-country`} autoComplete="country-name" value={country} disabled={sending} onChange={(event) => setCountry(event.target.value)} aria-invalid={submitted && !country} className={fieldClass(submitted && !country, country ? '' : 'text-ink-7 [&>option]:text-ink-3')}>
                        <option value="">{tx('Selecione o país')}</option>
                        {COUNTRY_CALLING_CODE_OPTIONS.map((option) => <option key={option.iso2} value={option.country}>{tx(option.country)}</option>)}
                      </select>, submitted && !country ? required : undefined)}
                  </div>
                  {field(`${tx('Assunto')} *`, `${id}-subject`,
                    <select id={`${id}-subject`} value={subject} disabled={sending} onChange={(event) => setSubject(event.target.value)} aria-invalid={submitted && !subject} className={fieldClass(submitted && !subject, subject ? '' : 'text-ink-7 [&>option]:text-ink-3')}>
                      <option value="">{tx('Selecione o motivo do contato')}</option>
                      {SUBJECTS.map((item) => <option key={item.title} value={item.title}>{tx(item.title)}</option>)}
                    </select>, submitted && !subject ? tx('Selecione o motivo do seu contato.') : undefined)}
                  {field(`${tx('Mensagem')} *`, `${id}-message`, <textarea id={`${id}-message`} rows={5} maxLength={1800} value={values.message} disabled={sending} onChange={(event) => set('message', event.target.value)} aria-invalid={Boolean(errors.message)} className={fieldClass(Boolean(errors.message), 'h-auto resize-y py-3.5 leading-[1.6]')} />, errors.message ? tx('Escreva sua mensagem.') : undefined)}
                  <div className="flex flex-col gap-1.5">
                    <FieldLabel htmlFor={`${id}-captcha`}>{tx('Verificação')} *</FieldLabel>
                    <div className="flex items-center gap-3">
                      <span className="flex h-12 min-w-[96px] shrink-0 select-none items-center justify-center rounded-2xl bg-wash-1 px-4 text-base font-semibold text-ink-3" aria-live="polite">{captcha ? `${captcha.question} =` : '…'}</span>
                      <input id={`${id}-captcha`} type="text" inputMode="numeric" autoComplete="off" maxLength={3} placeholder={tx('Resultado')} value={values.captchaAnswer} disabled={sending} onChange={(event) => set('captchaAnswer', event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.captchaAnswer)} className={fieldClass(Boolean(errors.captchaAnswer))} />
                    </div>
                    {errors.captchaAnswer ? <FieldError>{tx('Resolva a soma para continuar.')}</FieldError> : null}
                  </div>
                  <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                    <label htmlFor={`${id}-website`}>{tx('Site')}</label>
                    <input id={`${id}-website`} type="text" tabIndex={-1} autoComplete="off" value={values.website} onChange={(event) => set('website', event.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-normal text-ink-5">
                      <input type="checkbox" checked={agreed} disabled={sending} onChange={(event) => setAgreed(event.target.checked)} aria-invalid={submitted && !agreed} className="size-[22px] shrink-0 accent-[var(--color-ink-3)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-navy" />
                      <span>{tx('Li e concordo com a')} <Link href="/privacy" className="font-bold text-ink-3 underline">{tx('Política de Privacidade')}</Link> {tx('do Gringoou.')}</span>
                    </label>
                    {submitted && !agreed ? <FieldError>{required}</FieldError> : null}
                  </div>
                  {formError ? <FieldError className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3">{formError}</FieldError> : null}
                  <button type="submit" disabled={sending} aria-busy={sending} className={limeButton('w-full gap-2')}>
                    {sending ? (<><LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /><span>{tx('Enviando…')}</span></>) : tx('Enviar mensagem')}
                  </button>
                  <p className="text-xs text-ink-6">* {tx('Campos obrigatórios.')}</p>
                </form>
              )}
            </div>
          </div>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="flex flex-col items-center gap-12 py-16 text-center">
          <SectionTitle>{tx('Como podemos ajudar você?')}</SectionTitle>
          <ul className="m-0 grid w-full list-none grid-cols-1 gap-6 p-0 text-left md:grid-cols-6">
            {SUBJECTS.map((item, index) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className={`flex flex-col gap-3.5 rounded-[28px] border border-line-soft bg-wash-2 p-8 ${index < 3 ? 'md:col-span-2' : 'md:col-span-3'}`}>
                  <IconBadge icon={Icon} size={24} className="size-14" />
                  <h3 className="mt-1.5 text-lg font-semibold text-ink-3">{tx(item.title)}</h3>
                  <p className="text-[15px] leading-[1.65] text-ink-5">{tx(item.text)}</p>
                </li>
              );
            })}
          </ul>
        </SectionShell>

        <SectionShell innerClassName="py-16 lg:py-[104px]">
          <div className="flex flex-col items-center gap-6 rounded-[32px] bg-navy px-6 py-14 text-center lg:px-16 lg:py-[72px]">
            <h2 className="max-w-[640px] text-balance text-[28px] font-semibold leading-[1.14] text-white lg:text-[42px]">{tx('O mundo é grande. Nossa comunidade também.')}</h2>
            <p className="max-w-[640px] text-pretty text-base leading-[1.65] text-white/85 lg:text-lg">{tx('Conecte-se com brasileiros, descubra oportunidades e faça parte de uma comunidade que aproxima pessoas, negócios e histórias, independentemente das fronteiras.')}</p>
            <Link href="/#lista" className={limeButton('w-full sm:w-auto', 'white')}>{tx('Quero entrar na comunidade')}</Link>
            <p className="text-sm text-white/75">{tx('Gringoou. A comunidade brasileira pelo mundo.')}</p>
          </div>
        </SectionShell>
      </main>
    </LandingShell>
  );
}
