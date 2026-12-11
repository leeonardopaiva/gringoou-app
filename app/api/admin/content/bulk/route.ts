import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { BULK_DELETE_MAX } from '@/lib/admin-bulk-limits';
import { applyContentAction, type ContentAction, type ContentKind } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ACTIONS: Record<ContentKind, ContentAction[]> = { posts: ['remove', 'restore'], comments: ['hide', 'unhide'] };

const bodySchema = z.object({
  kind: z.enum(['posts', 'comments']),
  ids: z.array(z.string().trim().min(1).max(64)).min(1).max(BULK_DELETE_MAX),
  action: z.enum(['remove', 'restore', 'hide', 'unhide']),
  reason: z.string().trim().max(300).optional(),
});

/**
 * Ações REVERSÍVEIS em lote sobre posts (apagar/restaurar) e comentários (ocultar/reexibir): admin e moderador.
 * Usa a mesma função da ação individual; cada item é tratado separado e uma falha não impede os demais.
 * A exclusão definitiva em lote é só do administrador e passa por /api/admin/bulk-delete.
 */
export async function POST(request: Request) {
  const { session, response } = await requireModerationSession('moderation.content');
  if (response || !session) return response;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !ACTIONS[parsed.data.kind].includes(parsed.data.action)) {
    return NextResponse.json({ error: `Selecione de 1 a ${BULK_DELETE_MAX} itens e uma ação válida.` }, { status: 400 });
  }
  const { kind, action, reason } = parsed.data;
  const ids = Array.from(new Set(parsed.data.ids));

  const results: Array<{ id: string; ok: boolean; error?: string; status?: string }> = [];
  for (const id of ids) {
    try {
      const result = await applyContentAction(kind, id, action);
      results.push(result.found ? { id, ok: true, status: (result as { status?: string }).status } : { id, ok: false, error: 'Conteúdo não encontrado (talvez já tenha sido excluído).' });
    } catch (error) {
      console.error('Bulk content action failed', { kind, action, id, message: error instanceof Error ? error.name : 'unknown' });
      results.push({ id, ok: false, error: 'Não foi possível concluir a ação neste item.' });
    }
  }

  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: `content.bulk_${action}`,
    targetType: kind === 'posts' ? 'community_post' : 'post_comment',
    targetIds: results.filter((item) => item.ok).map((item) => item.id),
    reason,
    meta: { requested: ids.length, done: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length },
  });

  return NextResponse.json({ results });
}
