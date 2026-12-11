import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { BULK_DELETE_MAX } from '@/lib/admin-bulk-limits';
import { prisma } from '@/lib/prisma';
import { requireModerationSession } from '@/lib/require-moderation';

export const runtime = 'nodejs';
export const maxDuration = 60;

const bodySchema = z.object({
  action: z.literal('unpublish'),
  ids: z.array(z.string().trim().min(1).max(64)).min(1).max(BULK_DELETE_MAX),
  reason: z.string().trim().max(300).optional(),
});

/**
 * Despublicar notícias em lote (volta para rascunho): ação REVERSÍVEL, admin e moderador.
 * Mantém a data de publicação original, como a ação individual. Cada item é tratado separado.
 * A exclusão definitiva continua só do administrador (/api/admin/bulk-delete).
 */
export async function POST(request: Request) {
  const { session, response } = await requireModerationSession('news.manage');
  if (response || !session) return response;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Selecione de 1 a ${BULK_DELETE_MAX} notícias.` }, { status: 400 });
  const ids = Array.from(new Set(parsed.data.ids));

  const results: Array<{ id: string; ok: boolean; error?: string }> = [];
  for (const id of ids) {
    try {
      const done = await prisma.newsArticle.updateMany({ where: { id }, data: { status: 'DRAFT' } });
      results.push(done.count > 0 ? { id, ok: true } : { id, ok: false, error: 'Notícia não encontrada (talvez já tenha sido excluída).' });
    } catch (error) {
      console.error('Bulk news unpublish failed', { id, message: error instanceof Error ? error.name : 'unknown' });
      results.push({ id, ok: false, error: 'Não foi possível despublicar esta notícia.' });
    }
  }

  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: 'news.bulk_unpublish',
    targetType: 'news_article',
    targetIds: results.filter((item) => item.ok).map((item) => item.id),
    reason: parsed.data.reason,
    meta: { requested: ids.length, done: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length },
  });

  return NextResponse.json({ results });
}
