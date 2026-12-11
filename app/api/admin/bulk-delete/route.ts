import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BULK_DELETE_MAX, BULK_ENTITIES, executeBulkDelete, previewBulkDelete } from '@/lib/admin-bulk-delete';
import { requireAdminSession } from '@/lib/require-admin';
import { logAdminAction } from '@/lib/admin-audit';
import { permissionBlock } from '@/lib/authz/guard';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Frase que o admin digita para executar. */
const BULK_CONFIRMATION = 'EXCLUIR';

const bodySchema = z.object({
  entity: z.enum(BULK_ENTITIES),
  ids: z.array(z.string().cuid()).min(1).max(BULK_DELETE_MAX),
  dryRun: z.boolean().default(true),
  confirmation: z.string().optional(),
  confirmTestPayments: z.boolean().default(false),
  /** Motivo digitado por quem exclui; vai para o registro de auditoria (sem dados pessoais). */
  reason: z.string().trim().max(300).optional(),
  /** Negócios: o que a prévia listou, por id. */
  expected: z.record(z.string(), z.record(z.string(), z.array(z.string().cuid()).max(5000))).optional(),
});

/**
 * Exclusão em lote de eventos, notícias, banners, sugestões e negócios.
 *  { entity, ids, dryRun: true }                     -> prévia por item
 *  { entity, ids, dryRun: false, confirmation: 'EXCLUIR', ... } -> apaga item a item e devolve o resultado de cada um
 */
export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Selecione de 1 a ${BULK_DELETE_MAX} itens.` }, { status: 400 });
  const { entity, dryRun } = parsed.data;
  const ids = Array.from(new Set(parsed.data.ids));

  // Exclusão definitiva é só do administrador (moderadores usam as ações reversíveis da moderação).
  const { session, response } = await requireAdminSession('content.bulk-delete');
  if (response) return response;
  // Revogar um módulo também vale para a exclusão em lote dele.
  const modulePermission = ({ business: 'businesses.manage', event: 'events.manage', banner: 'banners.manage', news: 'news.manage' } as Record<string, string>)[entity];
  const blocked = modulePermission ? await permissionBlock({ role: session.user.role, email: session.user.email }, modulePermission) : null;
  if (blocked) return blocked;

  if (dryRun) {
    return NextResponse.json({ ...(await previewBulkDelete(entity, ids)), confirmation: BULK_CONFIRMATION });
  }
  if (parsed.data.confirmation !== BULK_CONFIRMATION) {
    return NextResponse.json({ error: `Digite ${BULK_CONFIRMATION} para confirmar.` }, { status: 400 });
  }

  const results = await executeBulkDelete({
    entity,
    ids,
    actorUserId: session.user.id,
    confirmTestPayments: parsed.data.confirmTestPayments,
    expected: parsed.data.expected,
  });
  // Sem dados pessoais: só identificadores e contagens.
  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: 'bulk.delete',
    targetType: entity,
    targetIds: results.filter((item) => item.ok).map((item) => item.id),
    reason: parsed.data.reason,
    meta: { requested: ids.length, deleted: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length },
  });
  return NextResponse.json({ results });
}
