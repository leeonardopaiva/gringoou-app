// Sem imports de servidor: a tela do admin e as rotas usam as mesmas chaves e rótulos.

/** Formulários públicos que gravam no registro durável (FormSubmission). */
export const FORM_KEYS = ['waitlist', 'waitlist_community', 'waitlist_business', 'contact'] as const;
export type FormKey = (typeof FORM_KEYS)[number];

export const FORM_KEY_LABEL: Record<FormKey, string> = {
  waitlist: 'Lista de espera',
  waitlist_community: 'Lista de espera (comunidade)',
  waitlist_business: 'Lista de espera (empresas)',
  contact: 'Fale conosco',
};

export const isFormKey = (value: unknown): value is FormKey =>
  typeof value === 'string' && (FORM_KEYS as readonly string[]).includes(value);

/** Origens aceitas da lista de espera. Qualquer outro valor vira "sem origem", sem erro. */
export const WAITLIST_SOURCES = ['community', 'business'] as const;
export type WaitlistSource = (typeof WAITLIST_SOURCES)[number];

export const normalizeWaitlistSource = (value: unknown): WaitlistSource | null =>
  typeof value === 'string' && (WAITLIST_SOURCES as readonly string[]).includes(value) ? (value as WaitlistSource) : null;

export const SUBMISSION_STATUSES = ['NEW', 'IN_PROGRESS', 'HANDLED', 'SPAM'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  NEW: 'Nova',
  IN_PROGRESS: 'Em andamento',
  HANDLED: 'Tratada',
  SPAM: 'Spam',
};

export const NOTIFY_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type NotifyStatus = (typeof NOTIFY_STATUSES)[number];

export const NOTIFY_STATUS_LABEL: Record<NotifyStatus, string> = {
  PENDING: 'Aguardando',
  SENT: 'Enviada',
  FAILED: 'Falhou',
  SKIPPED: 'Não enviada',
};

export const SUBMISSION_NOTE_MAX = 1000;
