/**
 * Provedores cujas credenciais podem ser geridas pelo painel SEM deploy: só os que criam o cliente a cada
 * uso. Os demais (OAuth, SMTP, Stripe, Upstash, Ably, Twilio, Cloudinary) continuam por variável de ambiente.
 * Sem acesso a banco ou rede (usado pela tela e pelo servidor). Nenhum campo aceita URL (sem SSRF).
 */
export type ProviderField = {
  name: string;
  label: string;
  secret: boolean;
  required: boolean;
  /** Variáveis de ambiente que valem na falta de configuração no painel (a primeira preenchida). */
  env: string[];
  pattern: RegExp;
};

export type ManagedProvider = { id: 'gemini' | 'anthropic' | 'sentry'; name: string; category: string; description: string; fields: ProviderField[] };

const KEY = /^[A-Za-z0-9_\-.=+/]{16,512}$/;

export const MANAGED_PROVIDERS: readonly ManagedProvider[] = [
  {
    id: 'gemini', name: 'Google Gemini', category: 'Inteligência artificial', description: 'Assistente e busca inteligente.',
    fields: [{ name: 'apiKey', label: 'Chave de API', secret: true, required: true, env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'API_KEY'], pattern: KEY }],
  },
  {
    id: 'anthropic', name: 'Claude (Anthropic)', category: 'Inteligência artificial', description: 'Provedor alternativo do assistente (a variável AI_PROVIDER define qual é usado).',
    fields: [{ name: 'apiKey', label: 'Chave de API', secret: true, required: true, env: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'], pattern: KEY }],
  },
  {
    id: 'sentry', name: 'Sentry (leitura)', category: 'Observabilidade', description: 'Consulta de incidentes na Central de Operações. Não é o DSN que envia os erros.',
    fields: [
      { name: 'token', label: 'Token de leitura (event:read)', secret: true, required: true, env: ['SENTRY_READ_TOKEN'], pattern: KEY },
      { name: 'org', label: 'Organização (slug)', secret: false, required: true, env: ['SENTRY_ORG'], pattern: /^[a-z0-9][a-z0-9-_]{0,63}$/i },
      { name: 'projects', label: 'Projetos autorizados (slugs separados por vírgula)', secret: false, required: true, env: ['SENTRY_PROJECT'], pattern: /^[a-z0-9][a-z0-9-_]{0,63}(\s*,\s*[a-z0-9][a-z0-9-_]{0,63}){0,9}$/i },
    ],
  },
];

export const getManagedProvider = (id: string) => MANAGED_PROVIDERS.find((item) => item.id === id) ?? null;
