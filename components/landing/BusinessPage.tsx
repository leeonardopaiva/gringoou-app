'use client';

import { Megaphone, MapPin, Briefcase, Target } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { LandingHeader } from './LandingHeader';
import { LandingFooter } from './LandingFooter';
import { WaitlistForm } from './WaitlistForm';
import {
  BenefitCards,
  CtaLink,
  DiasporaNumbers,
  Eyebrow,
  FaqList,
  FormSection,
  Highlight,
  ImageOverlapCallout,
  LandingImage,
  SectionLead,
  SectionShell,
  SectionTitle,
  StepCards,
  TextBand,
} from './blocks';

/** Página "Para empresas" (/landing/for-business). Abre a lista de espera já como "Empresa ou profissional". */
export function BusinessPage() {
  const { tx } = useLanguage();

  return (
    <div className="theme-light flex min-h-dvh flex-col bg-wash-2">
      <LandingHeader active="business" wide />
      <main>
        <section className="mx-auto grid w-full max-w-[1440px] items-center gap-8 pb-0 lg:grid-cols-2 lg:gap-0 lg:pb-14 lg:pt-2">
          <div className="px-5 pt-8 sm:px-8 lg:px-12 lg:pl-12 lg:pr-16 lg:pt-0 xl:pl-[120px]">
            <div className="flex flex-col items-center gap-[22px] text-center lg:items-start lg:text-left">
              <Eyebrow>{tx('PARA EMPRESAS E PROFISSIONAIS')}</Eyebrow>
              <SectionTitle as="h1" className="text-[36px] leading-[1.1] lg:text-[50px]">
                <span className="text-brand-strong">{tx('Sua empresa')}</span> {tx('mais perto da')} <Highlight>{tx('comunidade brasileira.')}</Highlight>
              </SectionTitle>
              <SectionLead className="max-w-[680px]">
                {tx('Divulgue seu negócio à comunidade brasileira no exterior. Ganhe visibilidade na sua região, apresente seus serviços, encontre talentos e crie novas oportunidades de negócios através da sua página de negócios.')}
              </SectionLead>
              <CtaLink>{tx('Criar a página da minha empresa')}</CtaLink>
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
              className="order-2 h-[230px] rounded-[28px] lg:order-1 lg:h-[360px] lg:rounded-[44px]"
            />
            <div className="order-1 flex flex-col items-center gap-[18px] text-center lg:order-2 lg:items-start lg:text-left">
              <SectionTitle className="max-w-[560px]">{tx('Mais do que divulgar. É estar onde seu cliente está.')}</SectionTitle>
              <SectionLead className="max-w-[680px]">
                {tx('O Gringoou aproxima empresas e profissionais brasileiros de uma comunidade que compartilha o idioma, a cultura e a busca por soluções de confiança em português.')}
              </SectionLead>
            </div>
          </div>
          <BenefitCards
            items={[
              { icon: MapPin, title: tx('Seja encontrado na sua região, na sua cidade.'), text: tx('Apresente sua empresa para brasileiros que procuram produtos e serviços próximos de onde vivem. Mais presença nas buscas relevantes para o seu negócio.') },
              { icon: Target, title: tx('Alcance o público certo.'), text: tx('Divulgue sua marca para uma audiência segmentada por localização e interesses, conectando suas ofertas às necessidades da comunidade brasileira.') },
              { icon: Briefcase, title: tx('Encontre profissionais brasileiros.'), text: tx('Divulgue oportunidades de trabalho e facilite a conexão com brasileiros que procuram vagas na sua cidade ou área de atuação.') },
              { icon: Megaphone, title: tx('Construa uma marca próxima da comunidade.'), text: tx('Compartilhe novidades, fortaleça sua reputação e facilite o contato com clientes que valorizam negócios conectados à cultura brasileira.') },
            ]}
          />
          <CtaLink>{tx('Quero fazer parte do Gringoou')}</CtaLink>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="grid grid-cols-1 items-center gap-8 py-16 lg:grid-cols-[480px_1fr] lg:gap-20">
          <div className="flex flex-col items-center gap-[18px] text-center lg:items-start lg:text-left">
            <SectionTitle className="max-w-[760px]">{tx('Sua página em 3 passos.')}</SectionTitle>
            <SectionLead className="max-w-[680px]">
              {tx('Da presença digital às oportunidades comerciais, o Gringoou foi pensado para simplificar a conexão entre empresas e brasileiros no exterior.')}
            </SectionLead>
            <CtaLink className="mt-3">{tx('Quero cadastrar minha empresa grátis')}</CtaLink>
          </div>
          <StepCards
            steps={[
              { title: tx('Crie seu perfil.'), text: tx('Entre na comunidade e configure sua conta.') },
              { title: tx('Apresente seu negócio.'), text: tx('Quando seu acesso estiver disponível, configure seu perfil para apresentar produtos, serviços e informações de contato à comunidade criando a página da sua empresa.') },
              { title: tx('Crie novas conexões.'), text: tx('Amplie sua presença, seja descoberto nas buscas e aproveite as ferramentas disponíveis para divulgar ofertas, oportunidades e sua marca.') },
            ]}
          />
        </SectionShell>

        <DiasporaNumbers
          title={tx('Uma comunidade que ultrapassa fronteiras.')}
          lead={tx('O mercado brasileiro no exterior representa uma oportunidade para empresas que querem crescer sem perder a conexão com suas origens.')}
          stats={[
            { value: '5', suffix: tx('milhões'), label: tx('de brasileiros vivendo no exterior') },
            { value: '130', label: tx('países com presença de brasileiros') },
          ]}
          support={tx('Onde existe uma comunidade brasileira, existe também uma demanda por produtos, serviços, informação e oportunidades de negócios.')}
          quote={tx('Seu próximo cliente pode estar mais perto do que você imagina. E procurando exatamente o que sua empresa oferece.')}
          note={tx('Dados sobre a comunidade brasileira internacional, não sobre usuários cadastrados no Gringoou.')}
        />

        <FaqList
          label={tx('Perguntas frequentes')}
          items={[
            { question: tx('Preciso ter uma empresa brasileira para participar?'), answer: tx('Não. Empresas e profissionais de diferentes origens podem ter interesse em participar, desde que ofereçam produtos, serviços ou oportunidades relevantes para brasileiros no exterior, conforme os critérios de cadastro da plataforma.') },
            { question: tx('Posso divulgar vagas de emprego para brasileiros?'), answer: tx('Sim. O Gringoou contempla oportunidades de emprego, aproximando empresas e profissionais brasileiros. A publicação estará sujeita às funcionalidades disponíveis e às regras da comunidade.') },
            { question: tx('Preciso pagar para participar?'), answer: tx('Não. A entrada na comunidade não exige a contratação de publicidade ou custo por acesso. O Gringoou prevê soluções de divulgação para empresas, com condições e formatos apresentados conforme a disponibilidade.') },
          ]}
        />

        <ImageOverlapCallout
          image={{ src: '/landing/empresas-equipe.jpg', alt: tx('Equipe reunida em volta de um notebook'), objectPosition: '50% 35%' }}
          title={tx('Sua empresa tem muito a oferecer. A comunidade brasileira tem muito a descobrir.')}
          text={tx('Faça parte do Gringoou e prepare seu negócio para estar mais próximo de brasileiros que procuram serviços, profissionais e oportunidades na sua região.')}
          cta={tx('Quero colocar minha empresa na comunidade')}
        />

        <FormSection>
          <WaitlistForm />
        </FormSection>
      </main>
      <LandingFooter />
    </div>
  );
}
