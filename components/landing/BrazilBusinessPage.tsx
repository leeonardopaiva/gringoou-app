'use client';

import {
  Bot,
  Briefcase,
  Building2,
  Code2,
  GraduationCap,
  HeartPulse,
  Landmark,
  Languages,
  LayoutGrid,
  MapPin,
  Megaphone,
  MessageCircle,
  Plane,
  Rocket,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Target,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { BUSINESS_SEGMENTS } from '@/lib/waitlist';
import { BusinessLeadForm } from './BusinessLeadForm';
import { Metric } from './CommunityMetrics';
import { LandingShell } from './LandingShell';
import {
  BenefitCards,
  CtaLink,
  Eyebrow,
  FaqList,
  FormSection,
  Highlight,
  ImageOverlapCallout,
  LandingImage,
  PullQuote,
  SectionLead,
  SectionShell,
  SectionTitle,
  StatNumber,
  StepCards,
  TextBand,
} from './blocks';

/** Eyebrow, título e texto de apoio centralizados. */
function SectionIntro({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <SectionTitle className="max-w-[860px]">{title}</SectionTitle>
      {text ? <SectionLead className="max-w-[720px]">{text}</SectionLead> : null}
    </div>
  );
}

/** Conversa de exemplo com o Gringo. Perfis fictícios. */
function GringoMockup() {
  const { tx } = useLanguage();
  const cards = [
    { sponsored: true, name: tx('Professora de inglês online'), place: tx('Brasil, atendimento internacional'), text: tx('Aulas individuais para brasileiros no exterior.') },
    { sponsored: false, name: tx('Especialista em inglês para imigrantes'), place: tx('Brasil, atendimento online'), text: tx('Inglês para o dia a dia e o trabalho.') },
  ];
  return (
    <figure className="m-0 flex w-full max-w-[640px] flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-[32px] bg-surface p-5 shadow-[0_24px_50px_-24px_rgba(11,42,107,0.2),0_1px_3px_rgba(11,42,107,0.05)] lg:p-7">
        <p className="max-w-[85%] self-end rounded-3xl rounded-br-lg bg-brand-strong px-4 py-3 text-[15px] leading-normal text-white">
          {tx('Gringo, moro nos Estados Unidos e procuro um professor de inglês brasileiro com aulas online.')}
        </p>
        <div className="flex items-end gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink-3 text-white">
            <Sparkles size={18} aria-hidden="true" />
          </span>
          <p className="max-w-[85%] rounded-3xl rounded-bl-lg bg-wash-2 px-4 py-3 text-[15px] leading-normal text-ink-3">
            {tx('Encontrei algumas opções de profissionais brasileiros que podem atender você à distância.')}
          </p>
        </div>
        {cards.map((card) => (
          <div key={card.name} className="ml-[46px] flex flex-col gap-1 rounded-3xl border-[1.5px] border-line-soft px-4 py-3">
            {card.sponsored ? <span className="w-fit rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-on-accent">{tx('Patrocinado')}</span> : null}
            <strong className="text-[15px] font-semibold text-ink-3">{card.name}</strong>
            <span className="text-[13px] font-medium text-brand-strong">{card.place}</span>
            <span className="text-[13px] leading-normal text-ink-5">{card.text}</span>
          </div>
        ))}
      </div>
      <figcaption className="text-center text-xs leading-[1.6] text-slate-500">{tx('Mockup conceitual. Perfis fictícios para fins ilustrativos.')}</figcaption>
    </figure>
  );
}

/** Página "Do Brasil para o Mundo" (/negocios-brasileiros): a estrutura de "Para empresas" com conteúdo para o Brasil. */
export function BrazilBusinessPage() {
  const { tx } = useLanguage();

  const segmentDetails = [
    { icon: HeartPulse, text: tx('Psicólogos, nutricionistas, personal trainers e terapeutas.') },
    { icon: GraduationCap, text: tx('Professores, escolas de idiomas, mentores e cursos online.') },
    { icon: Briefcase, text: tx('Advogados, contadores, consultores e assessores.') },
    { icon: Code2, text: tx('Agências, designers, desenvolvedores e profissionais digitais.') },
    { icon: ShoppingBag, text: tx('Lojas virtuais, fabricantes, artesãos e marcas brasileiras.') },
    { icon: Landmark, text: tx('Imobiliárias, corretores e profissionais de serviços financeiros.') },
    { icon: Plane, text: tx('Agências de viagens, operadores turísticos e consultores.') },
    { icon: UserRound, text: tx('Freelancers, especialistas e prestadores de serviços online.') },
    { icon: Building2, text: tx('Negócios de diferentes segmentos que desejam expandir.') },
  ];

  const stats = [
    { value: '5M', label: tx('brasileiros vivendo no exterior'), plus: true },
    { value: '130', label: tx('países com presença brasileira'), plus: true },
    { value: '24/7', label: tx('presença digital do seu negócio'), plus: false },
    { value: '1', label: tx('comunidade conectando oportunidades'), plus: false },
  ];

  return (
    <LandingShell active="business" brazil>
      <main>
        <section className="mx-auto grid w-full max-w-[1440px] items-center gap-8 pb-0 lg:grid-cols-2 lg:gap-0 lg:pb-14 lg:pt-2">
          <div className="px-5 pt-8 sm:px-8 lg:px-12 lg:pl-12 lg:pr-16 lg:pt-0 xl:pl-[120px]">
            <div className="flex flex-col items-center gap-[22px] text-center lg:items-start lg:text-left">
              <Eyebrow>{tx('GRINGOOU · DO BRASIL PARA O MUNDO')}</Eyebrow>
              <SectionTitle as="h1" className="text-[36px] leading-[1.1] lg:text-[50px]">
                <span className="text-brand-strong">{tx('Seu negócio')}</span> {tx('no Brasil. Seus clientes')} <Highlight>{tx('pelo mundo.')}</Highlight>
              </SectionTitle>
              <SectionLead className="max-w-[680px]">
                {tx('Conecte sua empresa a um mercado de mais de 5 milhões de brasileiros que vivem no exterior. Ofereça seus produtos e serviços, conquiste novos clientes e expanda suas oportunidades de negócio sem sair do Brasil.')}
              </SectionLead>
              <CtaLink>{tx('Quero levar meu negócio para o mundo')}</CtaLink>
              <p className="text-sm text-ink-5">{tx('Para empresas, empreendedores e profissionais brasileiros.')}</p>
              <div className="flex flex-col gap-5 text-left sm:flex-row sm:gap-10">
                <Metric value="5" size="text-[64px]">
                  {tx('milhões de brasileiros')}<br />{tx('no exterior')}
                </Metric>
                <Metric value="130" size="text-[48px]">
                  {tx('países, um mercado')}<br />{tx('sem fronteiras')}
                </Metric>
              </div>
            </div>
          </div>
          <LandingImage
            src="/landing/empresas-conversa.jpg"
            alt={tx('Dois homens conversando e sorrindo diante de um notebook')}
            sizes="(max-width: 1024px) 100vw, 720px"
            priority
            className="h-[350px] lg:h-[660px] lg:rounded-l-[44px]"
          />
        </section>

        <TextBand>{tx('A primeira rede social do imigrante brasileiro.')}</TextBand>

        <SectionShell innerClassName="flex flex-col items-center gap-8 lg:gap-12">
          <div className="grid w-full grid-cols-1 items-center gap-7 lg:grid-cols-[5fr_4fr] lg:gap-12">
            <LandingImage
              src="/landing/empresas-notebook.jpg"
              alt={tx('Pessoa usando notebook e celular em um café')}
              sizes="(max-width: 1024px) 100vw, 640px"
              className="order-2 h-[230px] rounded-[28px] lg:order-1 lg:h-[420px] lg:rounded-[44px]"
            />
            <div className="order-1 flex flex-col items-center gap-[18px] text-center lg:order-2 lg:items-start lg:text-left">
              <Eyebrow>{tx('UM NOVO MERCADO PARA O SEU NEGÓCIO')}</Eyebrow>
              <SectionTitle className="max-w-[560px]">{tx('Eles vivem fora do Brasil, mas continuam buscando soluções brasileiras.')}</SectionTitle>
              <SectionLead className="max-w-[680px]">
                {tx('Milhões de brasileiros vivem no exterior e continuam valorizando o atendimento em português, a cultura brasileira e a proximidade com profissionais que compreendem suas necessidades. Seja para contratar uma consultoria, realizar uma sessão de terapia online, aprender um idioma, contratar serviços especializados ou adquirir produtos brasileiros, existe um mercado internacional para quem empreende no Brasil.')}
              </SectionLead>
            </div>
          </div>
          <PullQuote>{tx('O Gringoou nasceu para conectar essas necessidades ao seu negócio.')}</PullQuote>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="flex flex-col items-center gap-8 lg:gap-12">
          <SectionIntro
            eyebrow={tx('NOVAS FRONTEIRAS PARA O SEU NEGÓCIO')}
            title={tx('O mundo pode ser o seu próximo mercado.')}
            text={tx('Amplie sua presença comercial, conecte-se com brasileiros que vivem no exterior e encontre novas oportunidades para crescer.')}
          />
          <BenefitCards
            items={[
              { icon: Users, title: tx('Conquiste clientes internacionais'), text: tx('Apresente seus produtos e serviços a brasileiros em diferentes países.') },
              { icon: TrendingUp, title: tx('Diversifique suas receitas'), text: tx('Amplie sua carteira de clientes e desenvolva fontes de receita internacional.') },
              { icon: Languages, title: tx('Conecte-se sem barreiras de idioma'), text: tx('Atenda clientes que compartilham seu idioma e sua cultura.') },
              { icon: Target, title: tx('Alcance o público certo'), text: tx('Ganhe visibilidade em uma comunidade especializada em brasileiros no exterior.') },
            ]}
          />
          <CtaLink>{tx('Quero expandir meu negócio')}</CtaLink>
        </SectionShell>

        <SectionShell innerClassName="flex flex-col items-center gap-8 lg:gap-12">
          <SectionIntro
            eyebrow={tx('PARA QUEM QUER IR ALÉM')}
            title={tx('Se o seu negócio pode atender à distância, ele pode chegar mais longe.')}
            text={tx('Independentemente do tamanho da sua empresa, o Gringoou conecta negócios brasileiros a novas possibilidades de atuação internacional.')}
          />
          <BenefitCards
            columns="lg:grid-cols-3"
            items={BUSINESS_SEGMENTS.map((segment, index) => ({ ...segmentDetails[index], title: tx(segment) }))}
          />
          <p className="max-w-[720px] text-balance text-center text-base leading-[1.65] text-ink-5">
            {tx('Não importa se você está começando, trabalha por conta própria ou já possui uma empresa consolidada. Se seus produtos ou serviços podem atender brasileiros no exterior, existe uma oportunidade para você no Gringoou.')}
          </p>
          <CtaLink>{tx('Cadastrar meu negócio na comunidade')}</CtaLink>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="grid grid-cols-1 items-center gap-8 py-16 lg:grid-cols-[480px_1fr] lg:gap-20">
          <div className="flex flex-col items-center gap-[18px] text-center lg:items-start lg:text-left">
            <Eyebrow>{tx('SIMPLES, DIGITAL E SEM FRONTEIRAS')}</Eyebrow>
            <SectionTitle className="max-w-[760px]">{tx('Do Brasil para o mundo em três passos.')}</SectionTitle>
            <CtaLink className="mt-3">{tx('Quero fazer parte do Gringoou')}</CtaLink>
            <p className="text-sm text-ink-5">{tx('Seu próximo mercado pode estar a poucos cliques de distância.')}</p>
          </div>
          <StepCards
            steps={[
              { title: tx('Cadastre seu negócio'), text: tx('Apresente sua marca, especialidade e os produtos ou serviços que oferece.') },
              { title: tx('Conecte-se à comunidade'), text: tx('Apresente seu negócio a brasileiros que buscam soluções como as suas.') },
              { title: tx('Transforme conexões em negócios'), text: tx('Receba contatos, desenvolva relacionamentos e conquiste clientes.') },
            ]}
          />
        </SectionShell>

        <SectionShell innerClassName="flex flex-col items-center gap-10 lg:gap-14">
          <SectionIntro eyebrow={tx('UM MERCADO GLOBAL QUE FALA A SUA LÍNGUA')} title={tx('O Brasil está em todo o mundo. Seu negócio também pode estar.')} />
          <div className="grid w-full grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6" role="group" aria-label={tx('Números da comunidade brasileira no exterior')}>
            {stats.map((stat) => (
              <StatNumber key={stat.label} {...stat} size="text-[72px] lg:text-[80px]" />
            ))}
          </div>
          <p className="max-w-[640px] text-balance text-center text-base leading-[1.65] text-ink-5">
            {tx('Uma comunidade que ultrapassa fronteiras, conecta culturas e aproxima empresas brasileiras de novas oportunidades comerciais.')}
          </p>
          <CtaLink>{tx('Quero fazer parte desse mercado')}</CtaLink>
          <p className="text-balance text-center text-xs leading-[1.6] text-slate-500">
            {tx('Dados sobre a comunidade brasileira internacional, não sobre usuários cadastrados no Gringoou.')}
          </p>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="flex flex-col items-center gap-8 lg:gap-12">
          <SectionIntro
            eyebrow={tx('INTELIGÊNCIA QUE CONECTA NECESSIDADES A SOLUÇÕES')}
            title={tx('Seu próximo cliente pode estar perguntando pelo seu serviço agora.')}
            text={tx('O Gringo é o agente de inteligência artificial do Gringoou, desenvolvido para ajudar brasileiros no exterior a encontrar informações, empresas, profissionais, produtos e serviços. Para o seu negócio, a proposta é criar uma nova possibilidade de descoberta comercial.')}
          />
          <GringoMockup />
          <p className="max-w-[720px] text-balance text-center text-base leading-[1.65] text-ink-5">
            {tx('Mais do que divulgar sua empresa, o Gringoou pretende conectar seu negócio ao momento em que um cliente busca uma solução.')}
          </p>
          <CtaLink>{tx('Quero conectar meu negócio a novas oportunidades')}</CtaLink>
        </SectionShell>

        <SectionShell innerClassName="flex flex-col items-center gap-8 lg:gap-12">
          <SectionIntro
            eyebrow={tx('MAIS VISIBILIDADE. MAIS OPORTUNIDADES.')}
            title={tx('Faça seu negócio ser encontrado por quem precisa dele.')}
            text={tx('Um ecossistema digital para aproximar empresas brasileiras de consumidores em diferentes partes do mundo.')}
          />
          <BenefitCards
            items={[
              { icon: Store, title: tx('Perfil empresarial'), text: tx('Apresente sua marca, serviços e contatos.') },
              { icon: MessageCircle, title: tx('Presença na comunidade'), text: tx('Conecte-se com brasileiros no exterior.') },
              { icon: Search, title: tx('Busca por categorias'), text: tx('Seja encontrado por quem procura sua especialidade.') },
              { icon: LayoutGrid, title: tx('Marketplace'), text: tx('Apresente produtos e soluções.') },
              { icon: Megaphone, title: tx('Gringo Ads'), text: tx('Amplie sua visibilidade com anúncios patrocinados.') },
              { icon: MapPin, title: tx('Segmentação geográfica'), text: tx('Direcione sua comunicação a mercados de interesse.') },
              { icon: Bot, title: tx('Inteligência artificial'), text: tx('Novas possibilidades de descoberta pelo Gringo.') },
              { icon: Star, title: tx('Avaliações'), text: tx('Construa reputação na comunidade.') },
            ]}
          />
          <p className="max-w-[720px] text-balance text-center text-base leading-[1.65] text-ink-5">
            {tx('O Gringoou está sendo desenvolvido para oferecer diferentes possibilidades de crescimento para o seu negócio.')}
          </p>
        </SectionShell>

        <ImageOverlapCallout
          image={{ src: '/landing/empresas-equipe.jpg', alt: tx('Equipe reunida em volta de um notebook'), objectPosition: '50% 35%' }}
          eyebrow={tx('CONSTRUINDO UMA COMUNIDADE GLOBAL')}
          title={tx('Grandes oportunidades começam com as conexões certas.')}
          text={tx('Estamos construindo um ecossistema que aproxima brasileiros no exterior de empresas, profissionais e empreendedores com o mesmo idioma, cultura e vontade de crescer.')}
        >
          <ul className="m-0 flex list-none flex-col items-center gap-3 p-0 sm:flex-row sm:flex-wrap sm:justify-center">
            {[tx('Uma comunidade especializada'), tx('Conexões com propósito comercial'), tx('Valorização dos negócios brasileiros')].map((item) => (
              <li key={item} className="flex items-center gap-2 rounded-full border border-white/25 px-4 py-2 text-sm font-semibold text-white">
                <Rocket size={16} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </ImageOverlapCallout>

        <div className="mt-12 lg:mt-24">
          <FaqList
            label={tx('Perguntas frequentes')}
            items={[
              { question: tx('Preciso morar no exterior para cadastrar minha empresa?'), answer: tx('Não. O Gringoou também foi pensado para quem atua no Brasil e quer atender brasileiros no exterior.') },
              { question: tx('Quais produtos e serviços posso oferecer?'), answer: tx('Serviços online, consultorias, cursos, produtos físicos, soluções digitais e outras atividades compatíveis com atendimento internacional, respeitando as exigências legais e profissionais.') },
              { question: tx('Preciso falar outro idioma?'), answer: tx('Não necessariamente. O público é formado por brasileiros, e você pode atender em português.') },
              { question: tx('Preciso abrir uma empresa em outro país?'), answer: tx('Não necessariamente. Observe as exigências fiscais, legais e regulatórias de cada mercado.') },
              { question: tx('Posso receber em dólar ou euro?'), answer: tx('Sim, com meios de pagamento compatíveis e respeitando as obrigações fiscais e cambiais.') },
              { question: tx('Quanto custa cadastrar meu negócio?'), answer: tx('As condições serão apresentadas no lançamento. Cadastre seu interesse para receber as novidades.') },
              { question: tx('Como aumentar a visibilidade?'), answer: tx('A proposta inclui anúncios patrocinados com segmentação por categoria, interesse e localização, conforme a disponibilidade de cada recurso.') },
            ]}
          />
        </div>

        <FormSection>
          <section id="lista" className="flex w-full scroll-mt-24 flex-col items-center gap-8">
            <SectionIntro
              eyebrow={tx('O PRÓXIMO PASSO DO SEU NEGÓCIO')}
              title={tx('Seu negócio não precisa de fronteiras.')}
              text={tx('Cadastre seu interesse e esteja entre as empresas e profissionais que farão parte dessa nova conexão entre o Brasil e o mundo.')}
            />
            <BusinessLeadForm />
          </section>
        </FormSection>
      </main>
    </LandingShell>
  );
}
