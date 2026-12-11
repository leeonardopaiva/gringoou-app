'use client';

import React, { useState } from 'react';
import {
  Download,
  ArrowRight,
  Search,
  Laptop,
  MoreHorizontal,
  User as UserIcon,
  Settings,
  CreditCard,
  LogOut,
  Building2,
  CalendarDays,
  Users,
  Home,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Avatar, AvatarGroup } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { Alert } from '../../components/ui/Alert';
import { Input, Textarea, Select, Checkbox, Toggle } from '../../components/ui/Input';
import { Modal, ConfirmModal } from '../../components/ui/Modal';
import { Dropdown } from '../../components/ui/Dropdown';
import { Skeleton } from '../../components/ui/Skeleton';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { Breadcrumb } from '../../components/ui/Breadcrumb';
import { Pagination } from '../../components/ui/Pagination';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { Autocomplete } from '../../components/ui/Autocomplete';
import { GringoouLogo } from '../../components/icons/GringoouLogo';
import { TrendsCarousel } from '../../components/app/TrendsCarousel';
import { HOME_SHORTCUTS, MORE_SHORTCUTS } from '../../components/navigation/shortcuts';
import { ServiceCard } from '../../components/ui/ServiceCard';
import { ArrowCircle } from '../../components/ui/ArrowCircle';
import { CommentsEmpty, CommentsHeading } from '../../components/ui/CommentsSection';
import { ScrollableRow } from '../../components/ui/ScrollableRow';
import { NavItem } from '../../components/Layout';
import { Metric } from '../../components/landing/CommunityMetrics';
import { InviteFriendDialog } from '../../components/app/InviteFriendDialog';
import { ReleaseReviewPanel, type ReleaseTestResult } from '../../components/admin/ReleaseReviewPanel';
import { BreakerCard } from '../../components/admin/BreakerCard';
import { ToastCard } from '../../components/feedback/ToastCard';
import { Home as HomeGlyph, Search as SearchGlyph, Users as UsersGlyph, MessageCircle as ChatGlyph } from 'lucide-react';
import { SidebarMenu, SidebarMenuItem } from '../../components/navigation/SidebarMenu';
import PostCard from '../../components/community/PostCard';
import { ContentColumn } from '../../components/ui/ContentColumn';
import { CharacterCounter } from '../../components/ui/CharacterCounter';
import { FeedCard } from '../../components/ui/FeedCard';
import { FieldError, FieldLabel, formFieldClassName } from '../../components/ui/FormField';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { WaitlistFormView, type WaitlistStatus, type WaitlistValues } from '../../components/landing/WaitlistForm';
import { BenefitCards, BenefitList, CtaLink, FaqList, ImageCallout, PullQuote, StatNumber, StepCards, StepColumns, TextBand } from '../../components/landing/blocks';
import {
  AssistantAnswerText, AssistantBackdrop, AssistantComposer, AssistantEmptyHero, AssistantFootnote, AssistantHeader, AssistantLabel,
  AssistantLoadingCard, AssistantMessageActions, AssistantQuickChips, AssistantReferenceLinks, AssistantSuggestions, AssistantUserBubble,
} from '../../components/assistant/AssistantParts';
import type { WaitlistField, WaitlistFieldErrors } from '../../lib/waitlist-form';

type FormDemoState = { values: WaitlistValues; errors: WaitlistFieldErrors; formError: string | null; status: WaitlistStatus; focus?: WaitlistField };
const filled: WaitlistValues = { name: 'Marina Souza', email: 'marina@exemplo.com', country: 'United States', website: '' };
const empty: WaitlistValues = { name: '', email: '', country: '', website: '' };
const formStates: Record<'Padrão' | 'Foco' | 'Erro de validação' | 'Falha de envio' | 'Enviando' | 'Sucesso', FormDemoState> = {
  'Padrão': { values: empty, errors: {}, formError: null, status: 'idle' },
  'Foco': { values: { ...empty, name: 'Marina Souza', email: 'marina' }, errors: {}, formError: null, status: 'idle', focus: 'email' },
  'Erro de validação': { values: { ...empty, email: 'marina@' }, errors: { name: 'Informe seu nome.', email: 'Digite um e-mail válido.', country: 'Selecione o país.' }, formError: null, status: 'idle' },
  'Falha de envio': { values: filled, errors: {}, formError: 'Não conseguimos conectar agora. Confira sua internet e tente novamente.', status: 'idle' },
  'Enviando': { values: filled, errors: {}, formError: null, status: 'sending' },
  'Sucesso': { values: filled, errors: {}, formError: null, status: 'success' },
};

const Section: React.FC<{
  index: string;
  eyebrow: string;
  title: string;
  code?: string;
  children: React.ReactNode;
}> = ({ index, eyebrow, title, code, children }) => (
  <section className="mx-auto max-w-4xl px-6 py-10">
    <p className="text-caption font-bold uppercase tracking-wide text-brand-500">
      {index} — {eyebrow}
    </p>
    <h2 className="mb-5 mt-1 text-h2 font-extrabold text-text">{title}</h2>
    <div className="rounded-card border border-slate-200 bg-surface p-6 shadow-sm">{children}</div>
    {code && (
      <pre className="mt-4 overflow-x-auto rounded-2xl bg-navy p-4 text-xs leading-relaxed text-white">
        <code>{code.trim()}</code>
      </pre>
    )}
  </section>
);

const Row: React.FC<{ label?: string; children: React.ReactNode; className?: string }> = ({
  label,
  children,
  className,
}) => (
  <div className={className}>
    {label && <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">{label}</p>}
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </div>
);

export default function StyleguidePage() {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [releaseTestEmail, setReleaseTestEmail] = useState('admin@exemplo.com');
  const [releaseResult, setReleaseResult] = useState<ReleaseTestResult>(null);
  const [quickActive, setQuickActive] = useState('home');
  const [toggleOn, setToggleOn] = useState(true);
  const [toggleOff, setToggleOff] = useState(false);
  const [tab, setTab] = useState('dia');
  const [underlineTab, setUnderlineTab] = useState('geral');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [segment, setSegment] = useState<'member' | 'business'>('business');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [city, setCity] = useState('');

  return (
    <div className="min-h-dvh bg-bg pb-24">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-navy px-6 py-3 text-white">
        <div className="flex items-center gap-3">
          <GringoouLogo size={22} className="brightness-0 invert" />
          <span className="text-caption font-semibold uppercase tracking-widest text-white/60">/ Styleguide</span>
        </div>
        <span className="text-caption text-white/50">Gringoou Design System · v1.0</span>
      </header>

      <Section
        index="00"
        eyebrow="Tema"
        title="Cores e tema claro/escuro"
        code={`// Use tokens, nunca cores fixas (bg-white, text-slate-900, text-[#132f40]).
// Cada token tem valor claro e escuro (app/theme.css, gerado por scripts/gen-theme.mjs).
<div className="bg-surface border border-border text-foreground">...</div>
<p className="text-muted-foreground">Texto de apoio</p>
<span className="bg-brand-100 text-brand-700">Selo da marca</span>

// Escala neutra (slate) e cores de status (red, amber, emerald...) também mudam sozinhas no escuro.
// Fundo escuro fixo com texto branco (não inverte): bg-navy, bg-scrim. Texto sobre amarelo/verde: text-on-accent.
// Trecho que deve ficar sempre claro (ex.: landing): className="theme-light".`}
      >
        <p className="mb-5 text-body-sm text-muted-foreground">
          Troque o tema em <strong>Perfil &gt; Editar perfil &gt; Aparência</strong>. Os blocos abaixo mudam junto com o tema.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['bg-bg', 'bg', 'text-foreground'],
            ['bg-surface', 'surface', 'text-foreground'],
            ['bg-slate-50', 'slate-50', 'text-slate-900'],
            ['bg-slate-100', 'slate-100', 'text-slate-900'],
            ['bg-slate-200', 'slate-200', 'text-slate-900'],
            ['bg-brand-100', 'brand-100', 'text-brand-800'],
            ['bg-brand-200', 'brand-200', 'text-brand-800'],
            ['bg-brand-strong', 'brand-strong', 'text-white'],
            ['bg-navy', 'navy', 'text-white'],
            ['bg-emerald-50', 'emerald-50', 'text-emerald-800'],
            ['bg-amber-50', 'amber-50', 'text-amber-800'],
            ['bg-red-50', 'red-50', 'text-red-800'],
          ].map(([bg, label, text]) => (
            <div key={label} className={`rounded-2xl border border-border px-3 py-4 text-caption font-bold ${bg} ${text}`}>
              {label}
            </div>
          ))}
        </div>
      </Section>

      <Section
        index="01"
        eyebrow="Botões"
        title="Buttons"
        code={`
import { Button } from '@/components/ui/Button';

<Button variant="primary">Primary</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="dark">Dark</Button>
<Button variant="ghost">Ghost</Button>
<Button variant="yellow">Yellow CTA</Button>
<Button variant="success">Success</Button>
<Button disabled>Disabled</Button>

<Button size="xs" /> <Button size="sm" /> <Button size="md" />
<Button size="lg" /> <Button size="xl" fullWidth />

<Button iconLeft={<Plus size={16} />}>Adicionar</Button>
<Button iconOnly aria-label="Buscar"><Search size={18} /></Button>
<Button loading>Confirmar</Button>
        `}
      >
        <div className="space-y-6">
          <Row label="Variantes">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="dark">Dark</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="yellow">Yellow CTA</Button>
            <Button variant="success">Success</Button>
            <Button disabled>Disabled</Button>
          </Row>

          <Row label="Tamanhos">
            <Button size="xs">XS</Button>
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button size="xl">XLarge</Button>
          </Row>

          <Row label="Com ícones & full width">
            <Button iconLeft={<span className="text-lg leading-none">+</span>}>Adicionar</Button>
            <Button variant="secondary" iconLeft={<Download size={16} />}>
              Download
            </Button>
            <Button variant="ghost" iconRight={<ArrowRight size={16} />}>
              Próximo
            </Button>
            <Button iconOnly aria-label="Buscar">
              <Search size={18} />
            </Button>
          </Row>

          <Button fullWidth size="xl" iconLeft={<span>✓</span>}>
            Confirmar e continuar
          </Button>
        </div>
      </Section>

      <Section
        index="02"
        eyebrow="Inputs & Forms"
        title="Form Controls"
        code={`
import { Input, Textarea, Select, Checkbox, Toggle } from '@/components/ui/Input';

<Input placeholder="Digite aqui..." />
<Input prefixIcon={<Search size={16} />} placeholder="Pesquisar..." />
<Input state="success" helperText="Nome válido" defaultValue="João Silva" />
<Input state="error" helperText="E-mail inválido" defaultValue="user@" />
<Input disabled placeholder="Somente leitura" />

<Textarea placeholder="Escreva sua mensagem..." />
<Select><option>Marketplace</option></Select>
<Checkbox label="Aceito os termos de uso" defaultChecked />
<Toggle checked={value} onChange={setValue} label="Notificações ativadas" />
        `}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Progresso</p>
              <ProgressBar value={65} label="Conclusão do perfil" />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Autocomplete</p>
              <Autocomplete
                value={city}
                onChange={setCity}
                options={['Sao Paulo, SP', 'Rio de Janeiro, RJ', 'Salvador, BA', 'Recife, PE']}
                placeholder="Busque uma cidade"
              />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Input padrão</p>
              <Input placeholder="Digite aqui..." />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Com ícone prefixo</p>
              <Input prefixIcon={<Search size={16} />} placeholder="Pesquisar..." />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Estado — sucesso</p>
              <Input state="success" helperText="Nome válido" defaultValue="João Silva" />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Estado — erro</p>
              <Input state="error" helperText="E-mail inválido" defaultValue="user@" />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Desabilitado</p>
              <Input disabled placeholder="Somente leitura" />
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Textarea</p>
              <Textarea placeholder="Escreva sua mensagem..." rows={3} />
            </div>
            <div>
              <p className="mb-1.5 text-caption font-bold text-slate-500">Select</p>
              <Select defaultValue="marketplace">
                <option value="marketplace">Marketplace</option>
                <option value="comunidade">Comunidade</option>
              </Select>
            </div>
            <Checkbox label="Aceito os termos de uso" defaultChecked />
            <Checkbox label="Receber notificações" />
            <Toggle checked={toggleOn} onChange={setToggleOn} label="Notificações ativadas" />
            <Toggle checked={toggleOff} onChange={setToggleOff} label="Modo escuro" />
          </div>
        </div>
      </Section>

      <Section
        index="03"
        eyebrow="Badges & Tags"
        title="Badges & Tags"
        code={`
import { Badge } from '@/components/ui/Badge';

<Badge tone="primary">Primary</Badge>
<Badge tone="success">Sucesso</Badge>
<Badge tone="destaque">Destaque</Badge>
<Badge tone="erro">Erro</Badge>
<Badge tone="neutro">Neutro</Badge>
<Badge.Novo /> <Badge.Pro />

<Badge dot="online" /> <Badge dot="ausente" /> <Badge dot="offline" />
<Badge tone="primary" variant="outline">Outline</Badge>
<Badge tone="primary" count={3} /> <Badge tone="erro" count={12} />
        `}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="primary">Primary</Badge>
          <Badge tone="success">Sucesso</Badge>
          <Badge tone="destaque">Destaque</Badge>
          <Badge tone="erro">Erro</Badge>
          <Badge tone="neutro">Neutro</Badge>
          <Badge.Novo />
          <Badge.Pro />
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <span className="inline-flex items-center gap-1 text-caption text-slate-500">
            <Badge dot="online" /> Online
          </span>
          <span className="inline-flex items-center gap-1 text-caption text-slate-500">
            <Badge dot="ausente" /> Ausente
          </span>
          <span className="inline-flex items-center gap-1 text-caption text-slate-500">
            <Badge dot="offline" /> Offline
          </span>
          <Badge tone="primary" variant="outline">
            Outline
          </Badge>
          <Badge tone="primary" count={3} />
          <Badge tone="erro" count={12} />
        </div>
      </Section>

      <Section
        index="04"
        eyebrow="Alertas & Notificações"
        title="Alerts & Toasts"
        code={`
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/components/feedback/ToastProvider';

<Alert tone="info" title="Informação" description="Uma atualização está disponível." onClose={fn} />
<Alert tone="success" title="Sucesso" description="Seu perfil foi atualizado." onClose={fn} />
<Alert tone="atenção" title="Atenção" description="Seu plano vence em 3 dias." onClose={fn} />
<Alert tone="erro" title="Erro" description="Não foi possível processar o pagamento." onClose={fn} />

const { showToast } = useToast();
showToast('Salvo com sucesso', 'success', 4000, { actionLabel: 'Desfazer', onAction: fn });
        `}
      >
        <div className="space-y-3">
          <Alert tone="info" title="Informação" description="Uma atualização está disponível para o seu plano." onClose={() => {}} />
          <Alert tone="success" title="Sucesso" description="Seu perfil foi atualizado com sucesso." onClose={() => {}} />
          <Alert tone="atencao" title="Atenção" description="Seu plano vence em 3 dias. Renove para manter o acesso." onClose={() => {}} />
          <Alert tone="erro" title="Erro" description="Não foi possível processar o pagamento." onClose={() => {}} />

          <p className="pb-1 pt-3 text-caption font-bold uppercase tracking-wide text-slate-400">Toast Notifications</p>
          <div className="flex flex-wrap gap-3">
            <div className="flex items-center gap-3 rounded-3xl bg-navy px-4 py-3 text-white shadow-lg">
              <span className="text-body-sm font-medium">Salvo com sucesso</span>
              <button className="text-body-sm font-bold text-brand-light hover:text-white">Desfazer</button>
            </div>
            <div className="flex items-center gap-3 rounded-3xl border border-amber-100 bg-amber-50 px-4 py-3 text-amber-700 shadow-lg">
              <span className="text-body-sm font-medium">Ação requer atenção</span>
              <button className="text-body-sm font-bold">OK</button>
            </div>
          </div>
        </div>
      </Section>

      <Section
        index="05"
        eyebrow="Cards"
        title="Card Components"
        code={`
import { Card } from '@/components/ui/Card';

<Card>
  <Card.Media src="..." badge={<Badge>Marketplace</Badge>} />
  <Card.Title>MacBook Pro 14"</Card.Title>
  <Card.Description>Produto em excelente estado.</Card.Description>
  <Card.Footer>
    <span className="text-h3 font-extrabold text-brand-500">US$ 12,499</span>
    <Button size="sm">Ver mais</Button>
  </Card.Footer>
</Card>

<Card><Card.Stat label="Usuários ativos" value="24.831" progress={68} /></Card>
<Card><Card.Profile avatar={<Avatar .../>} name="Maria Souza" role="Diretora" /></Card>
        `}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <Card.Media badge={<Badge tone="primary">Marketplace</Badge>}>
              <div className="flex h-full w-full items-center justify-center text-brand-500/40">
                <Laptop size={48} />
              </div>
            </Card.Media>
            <Card.Title>MacBook Pro 14&quot;</Card.Title>
            <Card.Description>Produto em excelente estado, acompanha carregador.</Card.Description>
            <Card.Footer>
              <span className="text-h3 font-extrabold text-brand-500">US$ 12,499</span>
              <Button size="sm">Ver mais</Button>
            </Card.Footer>
          </Card>

          <Card>
            <Card.Stat
              label="Usuários ativos"
              value="24.831"
              icon={<UserIcon size={18} />}
              delta={<Badge tone="success">+12,4%</Badge>}
              caption="vs. mês anterior"
              progress={68}
            />
          </Card>

          <Card>
            <Card.Profile
              avatar={<Avatar name="Maria Souza" size="lg" />}
              name="Maria Souza"
              role="Diretora de Marketing"
              badge={<Badge.Pro />}
              action={
                <Button size="sm" variant="secondary">
                  Seguir
                </Button>
              }
            />
          </Card>
        </div>
      </Section>

      <Section
        index="06"
        eyebrow="Avatares"
        title="Avatar & User"
        code={`
import { Avatar, AvatarGroup } from '@/components/ui/Avatar';

<Avatar name="Ana Lima" size="xs" /> <Avatar name="Carlos" size="sm" />
<Avatar name="Diego" size="md" status="online" />
<Avatar name="Luiza" size="lg" status="ausente" />
<Avatar name="João" size="xl" status="offline" />
<AvatarGroup avatars={members} max={4} totalCount={28} />
        `}
      >
        <Row>
          <Avatar name="Ana Lima" size="xs" />
          <Avatar name="Diego Melo" size="sm" />
          <Avatar name="Rafa" size="md" />
          <Avatar name="Luiza Prado" size="lg" status="online" />
          <Avatar name="João Silva" size="xl" status="ausente" />
          <Avatar name="Bia" size="md" status="offline" />
          <span className="mx-2 h-8 w-px bg-slate-200" />
          <AvatarGroup
            size="sm"
            max={4}
            totalCount={28}
            avatars={[
              { name: 'Ana' },
              { name: 'Bruno' },
              { name: 'Carla' },
              { name: 'Diego' },
              { name: 'Eva' },
            ]}
          />
        </Row>
      </Section>

      <Section
        index="07"
        eyebrow="Navegação & Tabs"
        title="Navigation"
        code={`
import { Tabs } from '@/components/ui/Tabs';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Pagination } from '@/components/ui/Pagination';

<Tabs variant="pill" items={[{label:'Dia',value:'dia'}, ...]} value={tab} onChange={setTab} />
<Tabs variant="underline" items={[...]} value={tab} onChange={setTab} />
<Breadcrumb items={[{label:'Início',href:'/'}, {label:'Marketplace',href:'/marketplace'}, {label:'Detalhes do produto'}]} />
<Pagination page={page} totalPages={9} onChange={setPage} />
        `}
      >
        <div className="space-y-6">
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Pill Tabs</p>
            <Tabs
              variant="pill"
              value={tab}
              onChange={setTab}
              items={[
                { label: 'Dia', value: 'dia' },
                { label: 'Semana', value: 'semana' },
                { label: 'Mês', value: 'mes' },
              ]}
            />
          </div>
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Underline Tabs</p>
            <Tabs
              variant="underline"
              value={underlineTab}
              onChange={setUnderlineTab}
              items={[
                { label: 'Visão geral', value: 'geral' },
                { label: 'Anúncios', value: 'anuncios' },
                { label: 'Comunidade', value: 'comunidade' },
                { label: 'Configurações', value: 'config' },
              ]}
            />
          </div>
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Breadcrumb</p>
            <Breadcrumb
              items={[
                { label: 'Início', href: '/' },
                { label: 'Marketplace', href: '/marketplace' },
                { label: 'Detalhes do produto' },
              ]}
            />
          </div>
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Pagination</p>
            <Pagination page={page} totalPages={9} onChange={setPage} />
          </div>
        </div>
      </Section>

      <Section
        index="08"
        eyebrow="Loading States"
        title="Skeletons & Loaders"
        code={`
import { Skeleton } from '@/components/ui/Skeleton';
import { Spinner } from '@/components/ui/Spinner';

<Skeleton.Card />
<Spinner size="xs" /> <Spinner size="sm" /> <Spinner size="md" /> <Spinner size="lg" />
<Button loading>Carregando...</Button>
        `}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Skeleton Card</p>
            <Skeleton.Card className="max-w-xs" />
          </div>
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Spinners</p>
            <div className="flex items-center gap-4">
              <Spinner size="xs" />
              <Spinner size="sm" />
              <Spinner size="md" />
              <Spinner size="lg" />
              <Button loading>Carregando...</Button>
            </div>
          </div>
        </div>
      </Section>

      <Section
        index="09"
        eyebrow="Modais & Dropdowns"
        title="Modal & Dropdown"
        code={`
import { Modal, ConfirmModal } from '@/components/ui/Modal';
import { Dropdown } from '@/components/ui/Dropdown';

<ConfirmModal
  open={open} onClose={close} onConfirm={fn}
  title="Confirmar ação"
  description="Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita."
  confirmLabel="Excluir" destructive
/>

<Dropdown
  trigger={<Avatar name="Você" size="sm" />}
  sections={[{ heading: 'Minha conta', items: [
    { label: 'Perfil', icon: <User size={16} />, onClick: fn },
    { label: 'Configurações', icon: <Settings size={16} />, onClick: fn },
    { label: 'Plano & Fatura', icon: <CreditCard size={16} />, onClick: fn },
  ]}, { items: [{ label: 'Sair', icon: <LogOut size={16} />, onClick: fn, destructive: true }] }]}
/>
        `}
      >
        <Row>
          <Button variant="secondary" onClick={() => setModalOpen(true)}>
            Abrir modal
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
            Abrir confirmação
          </Button>
          <Dropdown
            trigger={
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-body-sm font-semibold text-text">
                <Avatar name="Você" size="xs" />
                Menu <MoreHorizontal size={14} />
              </span>
            }
            sections={[
              {
                heading: 'Minha conta',
                items: [
                  { label: 'Perfil', icon: <UserIcon size={16} />, onClick: () => {} },
                  { label: 'Configurações', icon: <Settings size={16} />, onClick: () => {} },
                  { label: 'Plano & Fatura', icon: <CreditCard size={16} />, onClick: () => {} },
                ],
              },
              {
                items: [{ label: 'Sair', icon: <LogOut size={16} />, onClick: () => {}, destructive: true }],
              },
            ]}
          />
        </Row>
      </Section>

      <Section index="10" eyebrow="Componentes do produto" title="Trends & busca fullscreen">
        <div className="space-y-6">
          <TrendsCarousel
            items={[
              { href: '/businesses', category: 'Negócios', title: 'Mercado Brasileiro Central', description: 'Alimentação · Boston', icon: Building2 },
              { href: '/community', category: 'Comunidade', title: 'Dicas para quem acabou de chegar', description: 'Por Maria Souza', icon: Users },
              { href: '/events', category: 'Eventos', title: 'Encontro da comunidade', description: 'Sábado · 18h', icon: CalendarDays },
            ]}
          />
          <Button variant="secondary" onClick={() => setFullscreenOpen(true)}>Abrir busca fullscreen</Button>
          <div className="max-w-xs rounded-card bg-bg p-4">
            <p className="mb-3 text-caption font-bold uppercase tracking-wide text-muted-foreground">Sidebar navigation</p>
            <SidebarMenu label="Exemplo de navegação lateral">
              <SidebarMenuItem label="Home" icon={<Home size={18} />} active />
              <SidebarMenuItem label="Comunidade" icon={<Users size={18} />} />
              <SidebarMenuItem label="Negócios" icon={<Building2 size={18} />} badge="3" />
            </SidebarMenu>
          </div>
          <div className="max-w-lg bg-bg p-4">
            <p className="mb-3 text-caption font-bold uppercase tracking-wide text-muted-foreground">Community post & media thumbnail</p>
            <PostCard.Root>
              <PostCard.Header
                authorImage="/assets/logo26.png"
                authorName="Comunidade Gringoou"
                createdAt={new Date().toISOString()}
                locationLabel="Boston, MA"
              />
              <PostCard.Body
                postId="styleguide-post"
                content="A imagem usa uma miniatura compacta e pode ser ampliada em um modal fullscreen."
                imageUrl="https://picsum.photos/seed/gringoou-styleguide/900/600"
              />
            </PostCard.Root>
          </div>
        </div>
      </Section>

      <Section
        index="11"
        eyebrow="Conteúdo social"
        title="Feed cards & content columns"
        code={`
import { ContentColumn, FeedCard, CharacterCounter } from '@/components/ui';

<ContentColumn size="feed">
  <FeedCard.Root variant="sponsored">
    <FeedCard.Header />
    <FeedCard.Content text={description} />
    <FeedCard.Media src={imageUrl} alt={headline} />
    <FeedCard.Headline>{headline}</FeedCard.Headline>
    <FeedCard.CTA>Saiba mais</FeedCard.CTA>
  </FeedCard.Root>
</ContentColumn>
        `}
      >
        <div className="space-y-6 rounded-card bg-bg p-4">
          <div className="flex flex-wrap gap-3 text-caption font-semibold text-slate-500">
            <span>Feed: 600px</span>
            <span>Leitura: 720px</span>
            <span>Wide: 1120px</span>
            <CharacterCounter current={428} max={600} className="ml-auto" />
          </div>
          <ContentColumn size="feed">
            <FeedCard.Root variant="sponsored">
              <FeedCard.Header
                avatarUrl="/assets/logo26.png"
                avatarAlt="Gringoou"
                title="Mercado Brasileiro Central"
                subtitle="Boston, MA"
                badge={<FeedCard.SponsoredBadge />}
              />
              <FeedCard.Content text="Produtos brasileiros perto de você, atendimento em português e entrega na região. Passe para conhecer as novidades desta semana." />
              <FeedCard.Media src="https://picsum.photos/seed/gringoou-feed-card/900/675" alt="Produtos do mercado" />
              <FeedCard.Headline>Sabores do Brasil perto da sua comunidade</FeedCard.Headline>
              <div className="px-5 pb-4 pt-3">
                <FeedCard.CTA>Saiba mais</FeedCard.CTA>
              </div>
            </FeedCard.Root>
          </ContentColumn>
        </div>
      </Section>

      <Section
        index="12"
        eyebrow="Formulários"
        title="Formulário · Estados"
        code={`
import { WaitlistFormView } from '@/components/landing/WaitlistForm';
import { SegmentedControl, FieldLabel, FieldError, formFieldClassName } from '@/components/ui';

// Em produção use <WaitlistForm /> (estado e envio reais). O seletor de papel está fora do formulário por enquanto.
// O WaitlistFormView recebe tudo por props e serve para mostrar cada estado.
        `}
      >
        <div className="theme-light space-y-8 rounded-card bg-wash-2 p-4">
          <p className="text-caption text-slate-500">
            Componente: <code>WaitlistFormView</code> (apresentação) usado por <code>WaitlistForm</code> (comportamento real). O seletor "Quero participar como" fica fora do formulário até o endpoint salvar o papel; o <code>SegmentedControl</code> segue documentado na seção 13. O cartão reage à largura do próprio container: 560 px (desktop) e 350 px (celular).
          </p>
          {(['Padrão', 'Foco', 'Erro de validação', 'Falha de envio', 'Enviando', 'Sucesso'] as const).map((label) => {
            const state = formStates[label];
            return (
              <div key={label}>
                <p className="mb-3 font-mono text-caption font-bold text-slate-500">{label}</p>
                <div className="flex flex-wrap items-start gap-8">
                  {[560, 350].map((width) => (
                    <div key={width} style={{ width }}>
                      <p className="mb-2 font-mono text-caption text-slate-400">{width === 560 ? 'desktop' : 'mobile'} · {width}px</p>
                      <WaitlistFormView
                        idPrefix={`sg-${label}-${width}`.replace(/\s/g, '')}
                        values={state.values}
                        onValueChange={() => {}}
                        fieldErrors={state.errors}
                        formError={state.formError}
                        status={state.status}
                        locating={false}
                        onLocate={() => {}}
                        onSubmit={(event) => event.preventDefault()}
                        onBackToStart={() => {}}
                        forcedFocus={state.focus}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section
        index="13"
        eyebrow="Landing e páginas públicas"
        title="Blocos de página"
        code={`
import { CtaLink, TextBand, BenefitList, BenefitCards, StepColumns, StepCards, StatNumber, PullQuote, FaqList, ImageCallout } from '@/components/landing/blocks';
import { SegmentedControl, FieldLabel, FieldError } from '@/components/ui';
        `}
      >
        <div className="theme-light space-y-8 rounded-card bg-wash-2 p-4">
          <Row label="Botão pílula CTA (Button variant='strong' / CtaLink)">
            <Button variant="strong" size="xl">Quero entrar na comunidade</Button>
            <Button variant="strong" size="xl" disabled>Desabilitado</Button>
            <CtaLink fullWidthOnMobile={false}>CtaLink (âncora #lista)</CtaLink>
          </Row>
          <Row label="Seletor segmentado de papel">
            <div className="w-full max-w-sm">
              <SegmentedControl<'member' | 'business'>
                legend="Quero participar como"
                value={segment}
                onChange={setSegment}
                options={[{ value: 'member', label: 'Membro da comunidade' }, { value: 'business', label: 'Empresa ou profissional' }]}
              />
            </div>
          </Row>
          <Row label="Campo com rótulo: padrão, foco, erro">
            {(['default', 'focus', 'error'] as const).map((fieldState) => (
              <div key={fieldState} className="flex w-60 flex-col gap-1.5 @container">
                <FieldLabel htmlFor={`sg-field-${fieldState}`}>Nome</FieldLabel>
                <input id={`sg-field-${fieldState}`} defaultValue="Marina Souza" aria-invalid={fieldState === 'error'} className={formFieldClassName(fieldState)} />
                {fieldState === 'error' ? <FieldError>Informe seu nome.</FieldError> : null}
              </div>
            ))}
          </Row>
          <Row label="Faixa de texto">
            <div className="w-full overflow-hidden rounded-xl"><TextBand>REDE SOCIAL • IMIGRANTE • BRASILEIRO</TextBand></div>
          </Row>
          <Row label="Lista de benefícios e cartões de benefício">
            <div className="grid w-full gap-6 md:grid-cols-2">
              <BenefitList items={[{ icon: Users, title: 'Encontre brasileiros perto de você.', text: 'Conheça pessoas que vivem na mesma cidade.' }, { icon: Search, title: 'Descubra o que precisa.', text: 'Empresas, vagas e eventos brasileiros.' }]} />
              <BenefitCards items={[{ icon: Building2, title: 'Seja encontrado.', text: 'Apresente sua empresa na sua região.' }]} />
            </div>
          </Row>
          <Row label="Passos numerados (colunas e cartões)">
            <div className="w-full space-y-6">
              <StepColumns steps={[{ title: 'Entre para a comunidade.', text: 'Cadastre seu interesse.' }, { title: 'Encontre sua comunidade local.', text: 'Selecione sua cidade.' }]} />
              <StepCards steps={[{ title: 'Crie seu perfil.', text: 'Entre na comunidade e configure sua conta.' }, { title: 'Apresente seu negócio.', text: 'Crie a página da sua empresa.' }]} />
            </div>
          </Row>
          <Row label="Número em destaque e frase de impacto">
            <div className="flex w-full flex-wrap items-start justify-center gap-12">
              <StatNumber value="5" suffix="milhões" label="de brasileiros no exterior" />
              <StatNumber value="130" label="países com brasileiros" />
            </div>
            <PullQuote>Sempre existe uma conexão capaz de aproximar a gente.</PullQuote>
          </Row>
          <Row label="FAQ (details/summary nativo)">
            <div className="w-full"><FaqList label="Exemplo" items={[{ question: 'Quem pode fazer parte?', answer: 'Brasileiros que vivem no exterior.' }, { question: 'Preciso pagar?', answer: 'Não.' }]} /></div>
          </Row>
          <Row label="Banner de imagem com chamada">
            <div className="w-full"><ImageCallout image={{ src: '/landing/comunidade-sofa.jpg', alt: 'Grupo reunido em um sofá' }} title="Você mudou de país. Não precisa viver essa jornada sozinho." text="Texto de apoio do banner." cta="Quero entrar na comunidade" /></div>
          </Row>
          <p className="text-caption text-slate-500">Cabeçalho e rodapé da landing: <code>LandingHeader</code> (item ativo com aria-current) e <code>LandingFooter</code>, usados nas 3 rotas públicas.</p>
        </div>
      </Section>

      <Section
        index="14"
        eyebrow="Assistente Gringo"
        title="Peças do assistente"
        code={`
import { AssistantHeader, AssistantEmptyHero, AssistantQuickChips, AssistantUserBubble, AssistantLabel,
  AssistantAnswerText, AssistantReferenceLinks, AssistantMessageActions, AssistantSuggestions,
  AssistantLoadingCard, AssistantComposer, AssistantFootnote } from '@/components/assistant/AssistantParts';
// O fluxo (API, histórico, voz) continua em components/search/CommunityAssistantModal.tsx.
        `}
      >
        <div className="space-y-8">
          <p className="text-caption text-slate-500">Tela cheia nos dois tamanhos (a mesma peça no desktop e no celular). Fechar usa <code>CloseButton tone=&quot;raised&quot;</code>. O gatilho de abertura é o ícone de busca de <code>UnifiedSearchInput</code>.</p>
          <div className="flex flex-wrap items-start gap-8">
            {[{ label: 'desktop · 760px', width: 760 }, { label: 'mobile · 360px', width: 360 }].map(({ label, width }) => (
              <div key={label} style={{ width }}>
                <p className="mb-2 font-mono text-caption text-slate-400">Vazio · {label}</p>
                <div className="relative flex flex-col overflow-hidden rounded-card bg-bg">
                  <AssistantBackdrop />
                  <AssistantHeader cityLabel="Orlando" regionLabel="Orlando, FL" onClose={() => {}} />
                  <div className="relative px-4 pb-6">
                    <AssistantEmptyHero userName="Marina" />
                    <div className="mt-6">
                      <AssistantQuickChips chips={HOME_SHORTCUTS} extraChips={MORE_SHORTCUTS} disabled={false} onSelect={() => {}} />
                    </div>
                    <AssistantComposer draft="" onDraftChange={() => {}} onSubmit={(event) => event.preventDefault()} loading={false} voiceSupported voiceListening={false} onToggleVoice={() => {}} autoFocus={false} />
                    <AssistantFootnote />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-4 rounded-card bg-bg p-4">
              <p className="font-mono text-caption text-slate-400">Conversa: balão, resposta, referências, ações</p>
              <div className="flex justify-end"><AssistantUserBubble text="Restaurantes brasileiros perto de mim" /></div>
              <div>
                <AssistantLabel />
                <AssistantAnswerText text="Encontrei duas opções bem avaliadas na sua região." streaming />
                <AssistantReferenceLinks references={[{ id: '1', label: 'Mercado Brasileiro Central', href: '#', type: 'business' }, { id: '2', label: 'Feijoada no sábado', href: '#', type: 'event' }]} onNavigate={() => {}} />
                <AssistantMessageActions feedback="up" copied={false} onFeedback={() => {}} onShare={() => {}} />
              </div>
              <AssistantSuggestions suggestions={['Mostre só os abertos hoje', 'E eventos?']} onSelect={() => {}} />
            </div>
            <div className="space-y-4 rounded-card bg-bg p-4">
              <p className="font-mono text-caption text-slate-400">Carregando (sem prévia / com prévia) e erro</p>
              <AssistantLoadingCard stepLabel="Entendendo sua pergunta" preview={[]} onNavigate={() => {}} />
              <AssistantLoadingCard stepLabel="Cruzando recomendações da comunidade" preview={[{ id: '1', label: 'Mercado Brasileiro Central', href: '#', type: 'business' }]} onNavigate={() => {}} />
              <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm leading-6 text-red-700">Não foi possível responder agora. Tente novamente.</div>
            </div>
          </div>
        </div>
      </Section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Exemplo de modal" description="Este é o componente Modal padrão do design system.">
        <p className="text-body-sm text-slate-500">Conteúdo livre pode ser passado como children.</p>
      </Modal>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Confirmar ação"
        description="Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        destructive
      />

      <Modal
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        title="O que você procura?"
        description="Exemplo do padrão fullscreen usado pela busca assistida."
        fullscreen
      >
        <Input placeholder="Descreva o que você precisa..." />
      </Modal>

      <Section
        index="17"
        eyebrow="Refinamentos"
        title="Home, Acesso rápido, comentários, abas e convite"
        code={`
<ServiceCard href="/jobs" icon={Briefcase} label="Vagas" />   // ícone + texto em text-brand-600, borda border-line-tile, sem círculo
<ArrowCircle />                                                // mesma seta do carrossel de Trends e do banner de publicidade
<CommentsHeading title="Comentários sobre a vaga" count={3} />
<CommentsEmpty text="Seja a primeira pessoa a comentar." />
<ScrollableRow role="tablist">...abas...</ScrollableRow>       // seta aparece só quando há item escondido
<InviteFriendDialog open onClose={...} />                      // Web Share API; sem suporte, copia o link
`}
      >
        <div className="space-y-8">
          <Row label="Botões de categoria da Home (sem círculo, azul de marca, borda line-tile)">
            <div className="grid w-full max-w-sm grid-cols-3 gap-3">
              {HOME_SHORTCUTS.map((item) => <ServiceCard key={item.href} href={item.href} icon={item.icon} label={item.labelKey.replace('menu.', '')} onActivate={() => {}} />)}
            </div>
          </Row>
          <Row label="Acesso rápido (celular): só ícones, azul de marca, máx. 260 px, item ativo = círculo branco">
            <nav aria-label="Acesso rápido" className="flex h-[60px] w-full max-w-[260px] items-center justify-between rounded-full bg-brand-strong px-2 shadow-md">
              <NavItem label="Início" icon={<HomeGlyph size={22} />} active={quickActive === 'home'} onNavigate={() => setQuickActive('home')} />
              <NavItem label="Busca" icon={<SearchGlyph size={22} />} active={quickActive === 'search'} onNavigate={() => setQuickActive('search')} />
              <NavItem label="Comunidade" icon={<UsersGlyph size={22} />} active={quickActive === 'community'} onNavigate={() => setQuickActive('community')} />
              <NavItem label="Mensagens" icon={<ChatGlyph size={22} />} active={quickActive === 'inbox'} badge={2} onNavigate={() => setQuickActive('inbox')} />
            </nav>
          </Row>
          <Row label="Botão de ação do banner (mesma seta do Trends)">
            <ArrowCircle />
            <span className="rounded-md bg-navy px-2 py-1 text-caption font-bold leading-none text-white">Publicidade</span>
          </Row>
          <div>
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Seção de comentários: título e estado vazio</p>
            <CommentsHeading title="Comentários sobre a moradia" />
            <CommentsEmpty text="Seja a primeira pessoa a comentar." />
          </div>
          <div className="max-w-xs">
            <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">Abas roláveis com seta (estreite a janela)</p>
            <ScrollableRow role="tablist" scrollerClassName="gap-1" fadeClassName="from-surface via-surface/90">
              {['Todas', 'Política', 'Economia', 'Imigração', 'Cultura', 'Esportes'].map((label) => (
                <button key={label} type="button" role="tab" aria-selected={label === 'Todas'} className="h-11 shrink-0 whitespace-nowrap px-3 text-sm font-medium text-slate-500">{label}</button>
              ))}
            </ScrollableRow>
          </div>
          <div className="theme-light flex flex-wrap gap-10 rounded-card bg-wash-2 p-6">
            <Metric value="5" size="text-[88px]">milhões de<br /><span className="text-brand-strong">brasileiros</span><br />pelo mundo.</Metric>
            <Metric value="130" size="text-[72px]">Países<br />conectados.</Metric>
          </div>
          <Row label="Card de convite (setup inicial)">
            <Button variant="strong" onClick={() => setInviteOpen(true)}>Abrir card de convite</Button>
          </Row>
        </div>
      </Section>
      <InviteFriendDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />

      <Section
        index="18"
        eyebrow="Admin"
        title="Liberação por lote: revisar e testar o e-mail antes de enviar"
        code={`
<ReleaseAccessModal open onClose={...} countries={...} initialCountry="" onDone={...} />   // etapa 1: país e quantidade; etapa 2: revisão
<ReleaseAccessModal ... resend={{ entryId, email }} />                                      // reenvio por linha: pula direto para a revisão
<ReleaseReviewPanel subject html text count recipients testEmail onSendTest result />      // só apresenta; sem chamadas de rede

// Regras: o botão "Enviar N e-mails" só habilita após um teste ENVIADO DE VERDADE (comprovante assinado, 30 min);
// o servidor confere o comprovante em toda liberação e reenvio; a prévia é um <iframe sandbox=""> (sem scripts).
`}
      >
        <div className="space-y-4">
          <p className="max-w-2xl text-sm text-slate-500">Painel de revisão dentro do modal "Revisar e-mail antes de enviar". Abaixo, com dados de exemplo e sem chamadas de rede (o botão de teste só simula o resultado).</p>
          <div className="max-w-2xl rounded-card border border-slate-200 bg-surface p-5">
            <ReleaseReviewPanel
              subject="Seu acesso ao Gringoou foi liberado"
              html="<div style='font-family:Arial;padding:24px;text-align:center'><h1 style='color:#123b5d'>Maria, seu acesso foi liberado!</h1><p>Você já pode entrar na comunidade brasileira da sua região.</p></div>"
              text={'Maria, seu acesso foi liberado!\n\nCriar minha conta: https://exemplo.com/login?invite=CODIGO'}
              count={42}
              recipients={['m***@gmail.com', 'j***@hotmail.com', 'a***@outlook.com']}
              testEmail={releaseTestEmail}
              onTestEmailChange={setReleaseTestEmail}
              myEmail="admin@exemplo.com"
              onSendTest={() => setReleaseResult({ kind: 'success', message: `Teste enviado para ${releaseTestEmail} às 14:32. Confira a caixa de entrada e o spam.` })}
              testing={false}
              result={releaseResult}
            />
          </div>
          <Row label="Resultados possíveis do teste">
            <Button variant="neutral" size="sm" onClick={() => setReleaseResult({ kind: 'success', message: 'Teste enviado para admin@exemplo.com às 14:32. Confira a caixa de entrada e o spam.' })}>Sucesso</Button>
            <Button variant="neutral" size="sm" onClick={() => setReleaseResult({ kind: 'error', message: 'Não foi possível enviar o teste. Confira o SMTP e o remetente.' })}>Erro</Button>
            <Button variant="neutral" size="sm" onClick={() => setReleaseResult({ kind: 'nosend', message: 'Modo de desenvolvimento: nada foi enviado de verdade (a mensagem só aparece no log do servidor).' })}>Nada enviado (dev/SMTP ausente)</Button>
          </Row>
        </div>
      </Section>

      <Section
        index="19"
        eyebrow="Admin"
        title="Funcionalidades (disjuntores): pausar e religar funções sem deploy"
        code={`
<BreakerCard item={{ key, label, effect, essential, paused, reason, byName, at }} onToggle={abrirConfirmacao} />   // só apresenta; sem rede
// Tela: Admin > Funcionalidades (administrador raiz com SMS). Interruptor abre modal de confirmação; pausar exige motivo.
// Essenciais (login, redefinição de senha, MFA do admin, webhook do Stripe, a própria tela) ficam com cadeado e o servidor os recusa.
// Aviso fixo no topo do admin enquanto houver algo pausado: <BreakersBanner />
// Servidor: breakerBlock('chave') nas rotas; isBreakerOpen('chave') em e-mails automáticos (catálogo em lib/breakers-catalog.ts).
`}
      >
        <ul className="max-w-2xl space-y-3">
          <BreakerCard item={{ key: 'a', label: 'Fale conosco', effect: 'O formulário mostra uma mensagem e o e-mail de contato. Nenhuma mensagem é descartada em silêncio.', essential: false, paused: false, reason: null, byName: null, at: null }} onToggle={() => undefined} />
          <BreakerCard item={{ key: 'b', label: 'E-mail "Acesso liberado"', effect: 'A liberação por lote e o reenvio por linha ficam bloqueados e ninguém muda de estado.', essential: false, paused: true, reason: 'SMTP instável', byName: 'Maria Admin', at: '2030-01-31T14:32:00Z' }} onToggle={() => undefined} />
          <BreakerCard item={{ key: 'c', label: 'Webhook do Stripe', effect: 'Pausar faria pagamentos reais não serem registrados.', essential: true, paused: false, reason: null, byName: null, at: null }} />
        </ul>
      </Section>

      <Section
        index="20"
        eyebrow="Feedback"
        title="Toast: aviso rápido, suave e acessível"
        code={`
const { showToast } = useToast();
showToast('Alterações salvas.', 'success');            // 'success' | 'error' | 'info' | 'warning' (API inalterada)
showToast('Não foi possível salvar.', 'error');        // erro fica ~6 s; os demais ~4 s
showToast('Item removido.', 'info', 4000, { actionLabel: 'Desfazer', onAction });

// Posição (components/feedback/toast-layout.ts, única fonte dos deslocamentos):
//   desktop  canto inferior DIREITO, acima da barra recolhida do widget de mensagens
//            (se o painel do widget está aberto, passa para a esquerda dele)
//   celular  centralizado, acima da navegação "Acesso rápido" e do indicador do sistema (safe-area)
// No máximo 3 empilhados (novos embaixo), sem repetir a mesma mensagem; pausa com mouse e foco; Esc fecha.
// Sucesso e informação: role="status" (polite). Erro e aviso: role="alert".
`}
      >
        <div className="space-y-4">
          <p className="max-w-2xl text-sm text-slate-500">Cartão neutro (superfície do tema, borda fina e sombra larga); a cor semântica fica só no círculo do ícone. O X tem área de toque de 40 px.</p>
          <div className="grid grid-cols-[repeat(auto-fill,15rem)] gap-3">
            <ToastCard tone="success" title="Alterações salvas." onClose={() => undefined} />
            <ToastCard tone="success" title="Alterações salvas." description="Elas já aparecem para todas as pessoas da sua região." onClose={() => undefined} />
            <ToastCard tone="error" title="Não foi possível salvar agora." onClose={() => undefined} />
            <ToastCard tone="error" title="Não foi possível salvar agora." description="Confira sua conexão e tente novamente." onClose={() => undefined} />
            <ToastCard tone="warning" title="Sua sessão está quase expirando." onClose={() => undefined} />
            <ToastCard tone="warning" title="Sua sessão está quase expirando." description="Salve o que está fazendo para não perder." onClose={() => undefined} />
            <ToastCard tone="info" title="Nova versão disponível." onClose={() => undefined} />
            <ToastCard tone="info" title="Nova versão disponível." description="Recarregue a página para atualizar." actionLabel="Recarregar" onAction={() => undefined} onClose={() => undefined} />
          </div>
          <Row label="Posição">
            <p className="max-w-xl text-sm text-slate-600">Desktop: canto inferior direito, acima do widget de mensagens. Celular: centralizado na parte inferior, acima da navegação e do indicador do sistema.</p>
          </Row>
        </div>
      </Section>

      <Section
        index="21"
        eyebrow="Admin"
        title="Convites: abas, origem do cadastro e entradas de formulários"
        code={`
// Admin > Convites (components/admin/InvitesSection.tsx). Abas do design system (Tabs, pílula) em contêiner rolável no celular:
<Tabs items={[{ value: 'invites', label: 'Convites' }, { value: 'waitlist', label: 'Lista de espera' }, { value: 'forms', label: 'Entradas de formulários' }]} value={tab} onChange={setTab} />
// Lista de espera: filtro segmentado de origem com contagens (respeitam país, status e busca) e selo de origem em cada linha:
<SegmentedControl legend="Origem do cadastro" options={[{ value: '', label: 'Todos (120)' }, { value: 'community', label: 'Comunidade (80)' }, { value: 'business', label: 'Empresas (30)' }, { value: '__none__', label: 'Origem não registrada (10)' }]} value={source} onChange={setSource} />
<Badge tone="primary">Comunidade</Badge>  <Badge tone="destaque">Empresas</Badge>
// "Liberar acesso" vale para a lista pendente por país e quantidade; o filtro de origem não se aplica a ele (texto de apoio na tela).
// Entradas de formulários (components/admin/FormSubmissionsSection.tsx): caixa de entrada com filtros (formulário, origem, status,
// falha na notificação, datas, e-mail), detalhe em Modal padrão (campos como texto puro, nunca HTML), ações e nota interna.
// Selos de status: Nova=primary, Em andamento=destaque, Tratada=success, Spam=neutro. Notificação: Enviada=success, Falhou=erro, demais=neutro.
// Contador de NOVAS: pílula no item "Convites" do menu lateral (AdminShell), atualizada ao tratar uma entrada.
// Servidor: toda submissão é GRAVADA (FormSubmission) antes do e-mail; falha ao gravar = erro claro, nunca sucesso.
`}
      >
        <div className="max-w-3xl space-y-5">
          <div className="overflow-x-auto">
            <Tabs
              items={[
                { value: 'invites', label: 'Convites' },
                { value: 'waitlist', label: 'Lista de espera' },
                { value: 'forms', label: 'Entradas de formulários' },
              ]}
              value="waitlist"
              onChange={() => undefined}
            />
          </div>
          <SegmentedControl
            legend="Origem do cadastro"
            options={[
              { value: 'all', label: 'Todos (120)' },
              { value: 'community', label: 'Comunidade (80)' },
              { value: 'business', label: 'Empresas (30)' },
              { value: 'none', label: 'Origem não registrada (10)' },
            ]}
            value="community"
            onChange={() => undefined}
          />
          <Row label="Origem">
            <Badge tone="primary">Comunidade</Badge>
            <Badge tone="destaque">Empresas</Badge>
            <span className="text-xs text-slate-400">Origem não registrada</span>
          </Row>
          <Row label="Status">
            <Badge tone="primary">Nova</Badge>
            <Badge tone="destaque">Em andamento</Badge>
            <Badge tone="success">Tratada</Badge>
            <Badge tone="neutro">Spam</Badge>
          </Row>
          <Row label="Notificação">
            <Badge tone="success">Enviada</Badge>
            <Badge tone="erro">Falhou</Badge>
            <Badge tone="neutro">Não enviada</Badge>
          </Row>
          <Row label="Contador no menu">
            <span className="inline-flex items-center gap-3 rounded-2xl bg-wash-5 px-3 py-2 text-sm font-semibold text-brand-strong">
              Convites
              <span className="min-w-5 rounded-full bg-brand-500 px-1.5 text-center text-[11px] font-bold leading-5 text-white">3</span>
            </span>
          </Row>
        </div>
      </Section>

      <footer className="mx-auto max-w-4xl px-6 pb-10 pt-4 text-center text-caption text-slate-400">
        Gringoou Design System — components/ui · fonte Sora · tokens em app/globals.css
      </footer>
    </div>
  );
}
