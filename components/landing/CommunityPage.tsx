'use client';

import { Heart, MessageSquare, Search, Users } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { LandingHeader } from './LandingHeader';
import { LandingFooter } from './LandingFooter';
import { WaitlistForm } from './WaitlistForm';
import {
  BenefitList,
  CtaLink,
  DiasporaNumbers,
  Eyebrow,
  FaqList,
  FormSection,
  Highlight,
  ImageCallout,
  LandingImage,
  SectionLead,
  SectionShell,
  SectionTitle,
  StepColumns,
  TextBand,
} from './blocks';

/** Página "A comunidade" (/landing/community). Só abre a lista de espera como "Membro da comunidade". */
export function CommunityPage() {
  const { tx } = useLanguage();

  return (
    <div className="theme-light flex min-h-dvh flex-col bg-wash-2">
      <LandingHeader active="community" wide />
      <main>
        <section className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-8 pb-0 lg:gap-14 lg:px-12 lg:pb-12">
          <div className="flex flex-col items-center gap-5 px-5 pt-8 text-center lg:px-[72px] lg:pt-10">
            <Eyebrow>{tx('A COMUNIDADE BRASILEIRA PELO MUNDO')}</Eyebrow>
            <SectionTitle as="h1" className="max-w-[900px] text-[36px] leading-[1.1] lg:text-[60px]">
              <span className="text-brand-strong">{tx('Longe do Brasil.')}</span> {tx('Perto de quem é')} <Highlight>{tx('brasileiro.')}</Highlight>
            </SectionTitle>
            <SectionLead className="max-w-[820px]">
              {tx('Morar fora é uma experiência cheia de descobertas e desafios. No Gringoou, você encontra brasileiros na sua região, compartilha experiências, descobre serviços e oportunidades e faz parte de uma comunidade que entende sua jornada.')}
            </SectionLead>
            <CtaLink>{tx('Quero entrar na comunidade')}</CtaLink>
            <p className="-mt-1.5 text-sm leading-[1.6] text-slate-500">{tx('O Brasil pode estar longe. Nossa conexão, não.')}</p>
          </div>
          <LandingImage
            src="/landing/comunidade-selfie.jpg"
            alt={tx('Grupo de amigos sorrindo em uma selfie ao ar livre')}
            sizes="(max-width: 1440px) 100vw, 1344px"
            priority
            objectPosition="50% 60%"
            className="h-[300px] lg:h-[720px] lg:rounded-[44px]"
          />
        </section>

        <TextBand>{tx('A primeira rede social do imigrante brasileiro.')}</TextBand>

        <SectionShell innerClassName="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-20">
          <div className="lg:sticky lg:top-8">
            <LandingImage
              src="/landing/comunidade-terraco.jpg"
              alt={tx('Amigos comemorando juntos em um terraço')}
              sizes="(max-width: 1024px) 100vw, 560px"
              className="h-[330px] rounded-[28px] lg:mx-auto lg:h-[720px] lg:max-w-[560px] lg:rounded-b-[44px] lg:rounded-t-[280px]"
            />
          </div>
          <div className="flex flex-col items-stretch gap-[18px] lg:items-start">
            <SectionTitle className="max-w-[760px]">{tx('Sua vida no exterior fica melhor quando a gente se conecta.')}</SectionTitle>
            <SectionLead className="max-w-[680px]">
              {tx('O Gringoou reúne pessoas, experiências, informações e oportunidades em um espaço criado para quem vive longe de casa, mas continua perto das suas raízes.')}
            </SectionLead>
            <BenefitList
              items={[
                { icon: Users, title: tx('Encontre brasileiros perto de você.'), text: tx('Conheça pessoas que vivem na mesma cidade, faça novas amizades, amplie sua rede de contatos e fortaleça seus laços com a comunidade local.') },
                { icon: MessageSquare, title: tx('Compartilhe experiências reais.'), text: tx('Tire dúvidas, troque dicas sobre a vida no exterior e descubra como outros brasileiros lidaram com desafios parecidos com os seus.') },
                { icon: Search, title: tx('Descubra o que precisa na sua região.'), text: tx('Encontre empresas, profissionais, serviços, vagas de emprego e eventos brasileiros sem precisar procurar em dezenas de grupos diferentes.') },
                { icon: Heart, title: tx('Uma comunidade para trocar apoio.'), text: tx('Compartilhe informações, consulte avaliações e participe de conversas com outros brasileiros. Um espaço que valoriza respeito, colaboração e cuidado mútuo.') },
              ]}
            />
            <div className="mt-3">
              <CtaLink>{tx('Quero fazer parte dessa comunidade')}</CtaLink>
            </div>
          </div>
        </SectionShell>

        <SectionShell className="bg-surface" innerClassName="flex flex-col items-center gap-10 py-16 lg:gap-14">
          <div className="flex flex-col items-center gap-4 text-center">
            <SectionTitle className="max-w-[760px]">{tx('Conectar-se com brasileiros ficou mais fácil.')}</SectionTitle>
            <SectionLead className="max-w-[680px]">{tx('Uma comunidade digital feita para aproximar pessoas e simplificar a vida de quem mora fora do Brasil.')}</SectionLead>
          </div>
          <StepColumns
            steps={[
              { title: tx('Entre para a comunidade.'), text: tx('Cadastre seu interesse na lista de espera. Quando seu acesso estiver disponível, crie seu @perfil no Gringoou.') },
              { title: tx('Encontre sua comunidade local.'), text: tx('Selecione sua cidade e descubra brasileiros, conversas, serviços e oportunidades relevantes para onde você vive.') },
              { title: tx('Participe, compartilhe e conecte-se.'), text: tx('Publique no feed, crie seu grupo, faça perguntas, compartilhe experiências e encontre informações que podem ajudar você e outros brasileiros no exterior.') },
            ]}
          />
          <div className="flex w-full flex-col items-center gap-3.5">
            <CtaLink>{tx('Quero entrar no Gringoou')}</CtaLink>
            <p className="text-balance text-center text-sm leading-[1.6] text-slate-500">{tx('Sua comunidade está cada vez mais perto. Entre na lista para receber novidades sobre o acesso.')}</p>
          </div>
        </SectionShell>

        <DiasporaNumbers
          title={tx('Milhões de brasileiros. Diferentes histórias. Uma conexão em comum.')}
          lead={tx('Viver em outro país muda a rotina, os desafios e as oportunidades. Mas há algo que continua conectando todos nós: nossas origens.')}
          stats={[
            { value: '5', suffix: tx('milhões'), label: tx('de brasileiros construindo suas histórias no exterior') },
            { value: '130', label: tx('países onde brasileiros levam nossa cultura') },
          ]}
          support={tx('São milhões de histórias, conquistas e experiências que mostram a força da comunidade brasileira pelo mundo.')}
          quote={tx('Não importa quantos quilômetros separam você do Brasil. Sempre existe uma conexão capaz de aproximar a gente.')}
          note={tx('Os números mostram a dimensão da diáspora brasileira, não o total de membros ativos da plataforma.')}
        />

        <FaqList
          label={tx('Perguntas frequentes')}
          items={[
            { question: tx('Quem pode fazer parte do Gringoou?'), answer: tx('O Gringoou é voltado para brasileiros que vivem no exterior. Empresas e profissionais que atendem essa comunidade também podem participar, conforme as regras da plataforma.') },
            { question: tx('Posso encontrar brasileiros na cidade onde moro?'), answer: tx('Essa é uma das principais propostas do Gringoou. As comunidades são organizadas por localização para facilitar a descoberta de pessoas, informações, empresas e oportunidades próximas. A disponibilidade depende da região.') },
            { question: tx('Como o Gringoou ajuda a tornar as conexões mais seguras?'), answer: tx('A plataforma prevê avaliações e regras de convivência para apoiar decisões mais informadas e interações respeitosas. Ainda assim, é importante verificar informações, proteger seus dados pessoais e avaliar profissionais antes de contratar serviços.') },
          ]}
        />

        <ImageCallout
          image={{ src: '/landing/comunidade-sofa.jpg', alt: tx('Grupo de pessoas reunidas em um sofá numa sala de estar') }}
          title={tx('Você mudou de país. Não precisa viver essa jornada sozinho.')}
          text={tx('Faça parte da Rede Social do Imigrante Brasileiro, criada para conectar brasileiros, compartilhar experiências e abrir caminhos para novas amizades, descobertas e oportunidades.')}
          cta={tx('Quero entrar na comunidade')}
        />

        <FormSection>
          <WaitlistForm />
        </FormSection>
      </main>
      <LandingFooter />
    </div>
  );
}
