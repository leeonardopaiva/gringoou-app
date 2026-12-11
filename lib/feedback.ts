/** Rótulos dos relatos de produto (usados pelo formulário e pela Central de Feedbacks). Sem banco. */
export const FEEDBACK_CATEGORIES = {
  FUNCTIONALITY: 'Funcionalidade',
  IMPROVEMENT: 'Melhoria',
  BUG: 'Problema (bug)',
  USABILITY: 'Usabilidade',
  PERFORMANCE: 'Lentidão',
  DIFFICULTY: 'Dificuldade de uso',
  GENERAL: 'Feedback geral',
} as const;

export const FEEDBACK_STATUSES = {
  NEW: 'Nova',
  REVIEWED: 'Revisada',
  IN_PROGRESS: 'Em andamento',
  RESOLVED: 'Resolvida',
  DISMISSED: 'Descartada',
} as const;

export const FEEDBACK_PRIORITIES = { LOW: 'Baixa', NORMAL: 'Normal', HIGH: 'Alta', URGENT: 'Urgente' } as const;

export const FEEDBACK_MODULES = {
  feed: 'Feed e publicações',
  groups: 'Grupos',
  marketplace: 'Marketplace',
  businesses: 'Negócios',
  events: 'Eventos',
  jobs: 'Vagas',
  housing: 'Moradia',
  news: 'Notícias',
  messages: 'Mensagens',
  assistant: 'Assistente Gringo',
  profile: 'Perfil e conta',
  ads: 'Anúncios pagos',
  other: 'Outro',
} as const;

export type FeedbackCategory = keyof typeof FEEDBACK_CATEGORIES;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES;
export type FeedbackModule = keyof typeof FEEDBACK_MODULES;

/** Módulo provável a partir da rota em que a pessoa estava. */
export function moduleFromPath(path: string): FeedbackModule {
  const segment = path.split('/')[1] || 'home';
  const map: Record<string, FeedbackModule> = {
    home: 'feed', community: 'feed', groups: 'groups', marketplace: 'marketplace', businesses: 'businesses', events: 'events',
    jobs: 'jobs', housing: 'housing', news: 'news', inbox: 'messages', search: 'assistant', profile: 'profile', ads: 'ads', anuncios: 'ads',
  };
  return map[segment] ?? 'other';
}
