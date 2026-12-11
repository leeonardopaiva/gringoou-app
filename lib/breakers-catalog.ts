/**
 * Catálogo dos disjuntores: o único lugar que diz o que pode ser pausado, o que é essencial (travado) e o que
 * acontece quando o estado não pode ser lido. Sem acesso a banco ou rede: é usado pelo servidor e pela tela.
 *
 * Regras:
 * - Disjuntor ESSENCIAL (essential: true) nunca pausa: login, link de acesso, redefinição de senha, troca de
 *   e-mail, SMS do MFA do administrador, webhook do Stripe e a própria tela de disjuntores.
 * - failMode diz o que fazer quando não dá para ler o estado guardado:
 *   'failOpen' = segue como se estivesse ativo (baixo risco); 'failClosed' = trata como pausado (envio em massa).
 */

export type BreakerGroup = 'modules' | 'emails' | 'forms' | 'signups' | 'locked';
export type BreakerFailMode = 'failOpen' | 'failClosed';

export type BreakerDefinition = {
  key: string;
  label: string;
  group: BreakerGroup;
  /** Descrição curta do que muda quando está pausado (mostrada no modal de confirmação). */
  effect: string;
  essential: boolean;
  failMode: BreakerFailMode;
  /** Mensagem amigável devolvida ao usuário quando a função está pausada. */
  userMessage: string;
};

export const BREAKER_GROUPS: Record<BreakerGroup, string> = {
  modules: 'Funções da comunidade',
  emails: 'E-mails automáticos',
  forms: 'Formulários públicos',
  signups: 'Novas entradas',
  locked: 'Essenciais (sempre ativos)',
};

// Funções da comunidade: pausam só a CRIAÇÃO/interação. O que já existe continua visível e nada é apagado.
const moduleBreaker = (key: string, label: string, effect: string, userMessage: string): BreakerDefinition =>
  ({ key, label, group: 'modules', effect, userMessage, essential: false, failMode: 'failOpen' });

export const BREAKERS: readonly BreakerDefinition[] = [
  moduleBreaker('module.posts', 'Publicações', 'Ninguém publica no feed nem nos grupos. As publicações existentes continuam visíveis.', 'Novas publicações estão pausadas por enquanto.'),
  moduleBreaker('module.reactions', 'Curtidas', 'Ninguém curte publicações. As curtidas existentes continuam.', 'As curtidas estão pausadas por enquanto.'),
  moduleBreaker('module.comments', 'Comentários', 'Ninguém comenta em publicações, vagas, moradias e notícias. Os comentários existentes continuam visíveis.', 'Os comentários estão pausados por enquanto.'),
  moduleBreaker('module.group-creation', 'Criação de grupos', 'Ninguém abre grupo novo. Os grupos existentes funcionam normalmente.', 'A criação de grupos está pausada por enquanto.'),
  moduleBreaker('module.marketplace', 'Anúncios no Marketplace', 'Ninguém cria anúncio novo. Os anúncios existentes e as conversas continuam.', 'Novos anúncios no Marketplace estão pausados por enquanto.'),
  moduleBreaker('module.events', 'Cadastro de eventos', 'Ninguém cadastra evento novo. Os eventos existentes continuam visíveis.', 'O cadastro de eventos está pausado por enquanto.'),
  moduleBreaker('module.businesses', 'Cadastro de negócios', 'Ninguém cadastra negócio novo. Os negócios existentes continuam visíveis.', 'O cadastro de negócios está pausado por enquanto.'),
  moduleBreaker('module.jobs', 'Publicação de vagas', 'Ninguém publica vaga nova. As vagas existentes continuam visíveis.', 'A publicação de vagas está pausada por enquanto.'),
  moduleBreaker('module.housing', 'Anúncios de moradia', 'Ninguém publica moradia nova. As existentes continuam visíveis.', 'Novos anúncios de moradia estão pausados por enquanto.'),
  moduleBreaker('module.messaging', 'Envio de mensagens', 'Ninguém envia mensagem no chat. As conversas continuam legíveis.', 'O envio de mensagens está pausado por enquanto.'),
  moduleBreaker('module.assistant', 'Assistente Gringo', 'O assistente de IA para de responder.', 'O assistente está pausado por enquanto.'),
  {
    key: 'email.access-granted',
    label: 'E-mail "Acesso liberado"',
    group: 'emails',
    effect: 'A liberação por lote e o reenvio por linha ficam bloqueados e ninguém muda de estado. A prévia e o teste do e-mail continuam funcionando.',
    essential: false,
    failMode: 'failClosed',
    userMessage: 'A liberação de acessos está pausada por enquanto. Tente novamente mais tarde.',
  },
  {
    key: 'email.ad-moderation',
    label: 'E-mail de moderação de anúncio',
    group: 'emails',
    effect: 'A aprovação ou reprovação do anúncio continua valendo, mas o anunciante não recebe o e-mail.',
    essential: false,
    failMode: 'failOpen',
    userMessage: 'O aviso por e-mail está pausado. O resultado continua disponível no painel de anúncios.',
  },
  {
    key: 'email.payment-alert',
    label: 'Alerta de pagamento para campanha apagada',
    group: 'emails',
    effect: 'Os administradores não recebem o e-mail do alerta. O registro no log e no monitoramento continua.',
    essential: false,
    failMode: 'failOpen',
    userMessage: 'O alerta por e-mail está pausado.',
  },
  {
    key: 'form.contact',
    label: 'Fale conosco',
    group: 'forms',
    effect: 'O formulário mostra uma mensagem e o e-mail de contato. Nenhuma mensagem é descartada em silêncio.',
    essential: false,
    failMode: 'failOpen',
    userMessage: 'O formulário está pausado por enquanto. Escreva para contato@gringoou.com.',
  },
  {
    key: 'signup.waitlist',
    label: 'Cadastro na lista de espera',
    group: 'signups',
    effect: 'Ninguém novo entra na lista de espera. Quem já está na lista não é afetado.',
    essential: false,
    failMode: 'failOpen',
    userMessage: 'A lista de espera está pausada por enquanto. Volte em alguns minutos.',
  },
  {
    key: 'signup.account',
    label: 'Cadastro de nova conta',
    group: 'signups',
    effect: 'Ninguém consegue criar conta nova. Quem já tem conta continua entrando normalmente.',
    essential: false,
    failMode: 'failOpen',
    userMessage: 'Novos cadastros estão pausados por enquanto. Quem já tem conta continua entrando normalmente.',
  },
  // Travados: existem no catálogo só para a tela explicar por que não podem ser pausados.
  {
    key: 'lock.login',
    label: 'Login, logout e link de acesso',
    group: 'locked',
    effect: 'Pausar impediria todos de entrar.',
    essential: true,
    failMode: 'failOpen',
    userMessage: '',
  },
  {
    key: 'lock.password-reset',
    label: 'Redefinição de senha e troca de e-mail',
    group: 'locked',
    effect: 'Pausar deixaria pessoas sem como recuperar a conta.',
    essential: true,
    failMode: 'failOpen',
    userMessage: '',
  },
  {
    key: 'lock.admin-mfa',
    label: 'SMS do MFA do administrador',
    group: 'locked',
    effect: 'Pausar trancaria o próprio painel administrativo.',
    essential: true,
    failMode: 'failOpen',
    userMessage: '',
  },
  {
    key: 'lock.stripe-webhook',
    label: 'Webhook do Stripe',
    group: 'locked',
    effect: 'Pausar faria pagamentos reais não serem registrados.',
    essential: true,
    failMode: 'failOpen',
    userMessage: '',
  },
  {
    key: 'lock.breakers',
    label: 'Esta tela de Funcionalidades',
    group: 'locked',
    effect: 'Pausar impediria de religar o que foi pausado.',
    essential: true,
    failMode: 'failOpen',
    userMessage: '',
  },
] as const;

export type BreakerKey = (typeof BREAKERS)[number]['key'];

export const getBreakerDefinition = (key: string) => BREAKERS.find((item) => item.key === key) ?? null;

/** Estado guardado de um disjuntor pausado. Ausente = ativo. */
export type BreakerRecord = {
  paused: boolean;
  /** Obrigatório ao pausar. */
  reason: string | null;
  byId: string | null;
  /** ISO 8601. */
  at: string | null;
};

export const BREAKER_REASON_MAX = 300;
