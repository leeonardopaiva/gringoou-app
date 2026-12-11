/**
 * Catálogo de permissões: o ÚNICO lugar que diz o que existe e quem tem por padrão. Sem banco nem rede
 * (usado pelo servidor e pela tela).
 *
 * Regras:
 * - `roles` é o comportamento que o código já tinha. A política guardada no banco só pode BLOQUEAR o que está
 *   aqui; ela nunca concede nada além disso (não há como o painel elevar privilégio).
 * - `protected: true` não pode ser alterada pelo painel (a regra vive no servidor).
 * - `feature` liga a permissão a um item de Funcionalidades (lib/breakers-catalog.ts).
 * - Permissão fora deste catálogo é negada.
 *
 * Para registrar uma nova: adicione o item aqui e chame `permissionBlock` (ou passe a chave para
 * `requireAdminSession` / `requireModerationSession`) na rota. Ver docs/operations-center.md.
 */
export const ROLE_KEYS = ['USER', 'BUSINESS_OWNER', 'COMPANY', 'MODERATOR', 'ADMIN'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_LABELS: Record<RoleKey, string> = {
  USER: 'Membro',
  BUSINESS_OWNER: 'Dono de negócio',
  COMPANY: 'Empresa',
  MODERATOR: 'Moderador',
  ADMIN: 'Administrador',
};

export type PermissionCategory = 'Comunidade' | 'Anúncios e oportunidades' | 'Mensagens e assistente' | 'Moderação' | 'Administração' | 'Super Administrador';

export type PermissionDefinition = {
  key: string;
  label: string;
  description: string;
  category: PermissionCategory;
  roles: readonly RoleKey[];
  protected?: boolean;
  feature?: string;
  /** Outra permissão sem a qual esta não vale. */
  requires?: string;
};

const MEMBERS = ROLE_KEYS;
const MODERATION: readonly RoleKey[] = ['MODERATOR', 'ADMIN'];
const ADMINS: readonly RoleKey[] = ['ADMIN'];
const NONE: readonly RoleKey[] = [];

const rootOnly = (key: string, label: string, description: string): PermissionDefinition =>
  ({ key, label, description, category: 'Super Administrador', roles: NONE, protected: true });

export const PERMISSIONS: readonly PermissionDefinition[] = [
  { key: 'posts.create', label: 'Publicar na comunidade', description: 'Criar publicações no feed e nos grupos.', category: 'Comunidade', roles: MEMBERS, feature: 'module.posts' },
  { key: 'posts.react', label: 'Curtir publicações', description: 'Reagir a publicações da comunidade.', category: 'Comunidade', roles: MEMBERS, feature: 'module.reactions' },
  { key: 'comments.create', label: 'Comentar', description: 'Comentar em publicações, vagas, moradias e notícias.', category: 'Comunidade', roles: MEMBERS, feature: 'module.comments' },
  { key: 'groups.create', label: 'Criar grupos', description: 'Abrir um novo grupo.', category: 'Comunidade', roles: MEMBERS, feature: 'module.group-creation' },
  { key: 'groups.join', label: 'Entrar em grupos', description: 'Pedir para participar de um grupo. Sair continua sempre liberado.', category: 'Comunidade', roles: MEMBERS },
  { key: 'friends.request', label: 'Enviar convite de amizade', description: 'Adicionar outras pessoas.', category: 'Comunidade', roles: MEMBERS },
  { key: 'marketplace.listings.create', label: 'Anunciar no Marketplace', description: 'Criar anúncios de produtos.', category: 'Anúncios e oportunidades', roles: MEMBERS, feature: 'module.marketplace' },
  { key: 'events.create', label: 'Criar eventos', description: 'Cadastrar eventos.', category: 'Anúncios e oportunidades', roles: MEMBERS, feature: 'module.events' },
  { key: 'businesses.create', label: 'Cadastrar negócios', description: 'Cadastrar um negócio.', category: 'Anúncios e oportunidades', roles: MEMBERS, feature: 'module.businesses' },
  { key: 'jobs.create', label: 'Publicar vagas', description: 'Cadastrar vagas.', category: 'Anúncios e oportunidades', roles: MEMBERS, feature: 'module.jobs' },
  { key: 'housing.create', label: 'Publicar moradia', description: 'Cadastrar anúncios de moradia.', category: 'Anúncios e oportunidades', roles: MEMBERS, feature: 'module.housing' },
  { key: 'messages.send', label: 'Enviar mensagens', description: 'Iniciar conversas e responder no chat.', category: 'Mensagens e assistente', roles: MEMBERS, feature: 'module.messaging' },
  { key: 'assistant.use', label: 'Usar o assistente Gringo', description: 'Perguntas ao assistente de IA.', category: 'Mensagens e assistente', roles: MEMBERS, feature: 'module.assistant' },

  { key: 'moderation.content', label: 'Moderar conteúdo', description: 'Posts, comentários e anúncios do Marketplace.', category: 'Moderação', roles: MODERATION },
  { key: 'moderation.reports', label: 'Tratar denúncias', description: 'Denúncias de grupos, mensagens e comentários.', category: 'Moderação', roles: MODERATION },
  { key: 'news.manage', label: 'Editar notícias', description: 'Criar, publicar e remover notícias.', category: 'Moderação', roles: MODERATION },
  { key: 'users.suspend', label: 'Suspender acessos', description: 'Bloquear e reativar contas (nunca de administradores).', category: 'Moderação', roles: MODERATION },

  { key: 'users.manage', label: 'Editar usuários', description: 'Alterar dados e perfil de usuários.', category: 'Administração', roles: ADMINS },
  { key: 'users.delete', label: 'Excluir usuários', description: 'Exclusão definitiva, individual ou em lote.', category: 'Administração', roles: ADMINS, requires: 'users.manage' },
  { key: 'businesses.manage', label: 'Gerir negócios', description: 'Aprovar, reprovar, editar e excluir negócios.', category: 'Administração', roles: ADMINS },
  { key: 'events.manage', label: 'Gerir eventos', description: 'Aprovar, reprovar e editar eventos.', category: 'Administração', roles: ADMINS },
  { key: 'community.review', label: 'Revisar publicações', description: 'Aprovar ou remover publicações em análise.', category: 'Administração', roles: ADMINS },
  { key: 'content.bulk-delete', label: 'Exclusão em lote', description: 'Apagar vários registros de uma vez.', category: 'Administração', roles: ADMINS },
  { key: 'content.import', label: 'Importar dados', description: 'Importação por planilha.', category: 'Administração', roles: ADMINS },
  { key: 'regions.manage', label: 'Gerir regiões', description: 'Criar, editar e remover regiões.', category: 'Administração', roles: ADMINS },
  { key: 'banners.manage', label: 'Gerir banners', description: 'Banners da plataforma.', category: 'Administração', roles: ADMINS },
  { key: 'ads.moderate', label: 'Moderar anúncios pagos', description: 'Aprovar, reprovar e conciliar campanhas.', category: 'Administração', roles: ADMINS },
  { key: 'ads.payments', label: 'Ver pagamentos', description: 'Registro financeiro de pagamentos.', category: 'Administração', roles: ADMINS },
  { key: 'invites.manage', label: 'Convites e lista de espera', description: 'Convites, lista de espera, liberação de acesso e formulários.', category: 'Administração', roles: ADMINS },
  { key: 'utm.grant', label: 'Autorizar gestores de UTM', description: 'Dar ou tirar o acesso de gestor de UTM.', category: 'Administração', roles: ADMINS },
  { key: 'analytics.read', label: 'Ver analytics', description: 'Indicadores de uso.', category: 'Administração', roles: ADMINS },

  rootOnly('operations.access', 'Central de Operações', 'Visão geral, monitoramento, feedbacks e auditoria.'),
  rootOnly('operations.permissions.manage', 'Gerir permissões', 'Esta matriz.'),
  rootOnly('operations.features.manage', 'Gerir funcionalidades', 'Pausar e religar funções.'),
  rootOnly('integrations.manage', 'Gerir integrações', 'Credenciais e testes de serviços externos.'),
  rootOnly('emails.system', 'E-mails do sistema', 'Prévia e teste dos e-mails.'),
  rootOnly('ads.plans', 'Planos e cupons', 'Preços dos pacotes de anúncio e cupons de cortesia.'),
] as const;

const BY_KEY = new Map(PERMISSIONS.map((item) => [item.key, item]));
export const getPermissionDefinition = (key: string) => BY_KEY.get(key) ?? null;
export const isDynamicPermission = (key: string) => Boolean(BY_KEY.get(key) && !BY_KEY.get(key)!.protected);

export type Denials = Partial<Record<RoleKey, string[]>>;

/** Vale a permissão para este perfil, dada a lista de bloqueios? (Sem considerar o administrador raiz.) */
export function roleAllows(role: string, key: string, denials: Denials): boolean {
  const definition = BY_KEY.get(key);
  if (!definition || !definition.roles.includes(role as RoleKey)) return false;
  if (!definition.protected && denials[role as RoleKey]?.includes(key)) return false;
  return definition.requires ? roleAllows(role, definition.requires, denials) : true;
}

/** Descarta o que não existe, é protegido ou não se aplica ao perfil: nada disso tem efeito. */
export function sanitizeDenials(input: unknown): Denials {
  const result: Denials = {};
  if (!input || typeof input !== 'object') return result;
  for (const role of ROLE_KEYS) {
    const list = (input as Record<string, unknown>)[role];
    if (!Array.isArray(list)) continue;
    const valid = [...new Set(list.filter((key): key is string => typeof key === 'string' && isDynamicPermission(key) && BY_KEY.get(key)!.roles.includes(role)))].sort();
    if (valid.length) result[role] = valid;
  }
  return result;
}

export type PolicyChange = { role: RoleKey; permission: string; effect: 'blocked' | 'allowed' };

export function diffDenials(before: Denials, after: Denials): PolicyChange[] {
  const changes: PolicyChange[] = [];
  for (const role of ROLE_KEYS) {
    const old = new Set(before[role] ?? []);
    const next = new Set(after[role] ?? []);
    for (const permission of next) if (!old.has(permission)) changes.push({ role, permission, effect: 'blocked' });
    for (const permission of old) if (!next.has(permission)) changes.push({ role, permission, effect: 'allowed' });
  }
  return changes;
}
