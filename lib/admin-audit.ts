import 'server-only';
import { after } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Registro das ações de administradores e moderadores.
 *
 * Grava UMA linha JSON por ação no log do servidor (`console.info`), com o prefixo fixo `admin_audit`:
 *   { event: 'admin_audit', at, actorId, actorRole, action, targetType, targetIds, count, reason, meta }
 *
 * Só entram identificadores (o id de quem agiu e o id do alvo), o tipo da ação, contagens e o motivo digitado
 * por quem agiu. NUNCA entram texto de post ou comentário, nome, e-mail, telefone nem endereço.
 *
 * Onde fica: no log de runtime da Vercel e na tabela AdminAuditLog (tela Central de Operações › Auditoria).
 * A tabela é só de inserção: o app não tem rota que altere ou apague linhas. Se a gravação no banco falhar,
 * a ação segue e a linha continua no log.
 */

export type AdminActor = { id: string; role: string };

export type AdminAuditEntry = {
  actor: AdminActor;
  /** Ex.: content.remove, content.delete, user.suspend, bulk.delete. */
  action: string;
  targetType: string;
  targetIds?: string[];
  reason?: string | null;
  /** Padrão "success". */
  result?: 'success' | 'denied' | 'failure';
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
    ...(entry.result ? { result: entry.result } : {}),
    reason: typeof entry.reason === 'string' && entry.reason.trim() ? entry.reason.trim().slice(0, MAX_REASON) : null,
    ...(entry.meta ? { meta: entry.meta } : {}),
  };
};

const persist = async (record: ReturnType<typeof buildAdminAuditRecord>) => {
  try {
    await prisma.adminAuditLog.create({
      data: {
        actorId: record.actorId,
        actorRole: record.actorRole,
        action: record.action,
        targetType: record.targetType,
        targetIds: record.targetIds,
        result: record.result ?? 'success',
        reason: record.reason,
        meta: record.meta,
        createdAt: new Date(record.at),
      },
    });
  } catch (error) {
    console.error('[audit] não foi possível gravar no banco', record.action, error instanceof Error ? error.name : 'unknown');
  }
};

export const logAdminAction = (entry: AdminAuditEntry): Promise<void> => {
  try {
    const record = buildAdminAuditRecord(entry);
    console.info(JSON.stringify(record));
    try {
      // Dentro de uma requisição, grava depois da resposta sem que a função serverless seja congelada antes.
      after(() => persist(record));
      return Promise.resolve();
    } catch {
      return persist(record);
    }
  } catch {
    // O registro nunca pode derrubar a ação do administrador.
    return Promise.resolve();
  }
};
