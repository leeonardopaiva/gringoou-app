import 'server-only';

/**
 * Registro das ações de administradores e moderadores.
 *
 * Grava UMA linha JSON por ação no log do servidor (`console.info`), com o prefixo fixo `admin_audit`:
 *   { event: 'admin_audit', at, actorId, actorRole, action, targetType, targetIds, count, reason, meta }
 *
 * Só entram identificadores (o id de quem agiu e o id do alvo), o tipo da ação, contagens e o motivo digitado
 * por quem agiu. NUNCA entram texto de post ou comentário, nome, e-mail, telefone nem endereço.
 *
 * Onde fica: no log de runtime da Vercel (e em qualquer destino de logs ligado ao projeto). Não há tabela
 * própria, então a retenção é a do plano da Vercel (curta) e o log não é um histórico permanente.
 */

export type AdminActor = { id: string; role: string };

export type AdminAuditEntry = {
  actor: AdminActor;
  /** Ex.: content.remove, content.delete, user.suspend, bulk.delete. */
  action: string;
  targetType: string;
  targetIds?: string[];
  reason?: string | null;
  /** Só números, textos curtos fixos e booleanos (sem dados pessoais). */
  meta?: Record<string, string | number | boolean | null>;
};

const MAX_LOGGED_IDS = 100;
const MAX_REASON = 300;

export const buildAdminAuditRecord = (entry: AdminAuditEntry, at = new Date()) => {
  const ids = entry.targetIds ?? [];
  return {
    event: 'admin_audit' as const,
    at: at.toISOString(),
    actorId: entry.actor.id,
    actorRole: entry.actor.role,
    action: entry.action,
    targetType: entry.targetType,
    targetIds: ids.slice(0, MAX_LOGGED_IDS),
    count: ids.length,
    reason: typeof entry.reason === 'string' && entry.reason.trim() ? entry.reason.trim().slice(0, MAX_REASON) : null,
    ...(entry.meta ? { meta: entry.meta } : {}),
  };
};

export const logAdminAction = (entry: AdminAuditEntry) => {
  try {
    console.info(JSON.stringify(buildAdminAuditRecord(entry)));
  } catch {
    // O registro nunca pode derrubar a ação do administrador.
  }
};
