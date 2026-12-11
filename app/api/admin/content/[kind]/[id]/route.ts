import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { applyContentAction, type ContentAction, type ContentKind } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

type Context = { params: Promise<{ kind: string; id: string }> };

const ACTIONS: Record<ContentKind, ContentAction[]> = { posts: ['remove', 'restore'], comments: ['hide', 'unhide'] };
const parseKind = (value: string): ContentKind | null => (value === 'posts' || value === 'comments' ? value : null);
const idSchema = z.string().trim().min(1).max(64);
const patchSchema = z.object({
  action: z.enum(['remove', 'restore', 'hide', 'unhide']),
  reason: z.string().trim().max(300).optional(),
});
const deleteSchema = z.object({ reason: z.string().trim().max(300).optional() });

/** Apagar/ocultar (reversível) ou restaurar, por PATCH { action, reason? }. */
export async function PATCH(request: Request, context: Context) {
  const { session, response } = await requireModerationSession('moderation.content');
  if (response || !session) return response;
  const { kind: rawKind, id } = await context.params;
  const kind = parseKind(rawKind);
  const body = patchSchema.safeParse(await request.json().catch(() => null));
  if (!kind || !idSchema.safeParse(id).success || !body.success || !ACTIONS[kind].includes(body.data.action)) {
    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  }
  const result = await applyContentAction(kind, id, body.data.action);
  if (!result.found) return NextResponse.json({ error: 'Conteúdo não encontrado.' }, { status: 404 });
  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: `content.${body.data.action}`,
    targetType: kind === 'posts' ? 'community_post' : 'post_comment',
    targetIds: [id],
    reason: body.data.reason,
    meta: 'status' in result && result.status ? { resultingStatus: result.status } : undefined,
  });
  return NextResponse.json({ ok: true, ...('status' in result && result.status ? { status: result.status } : {}) });
}

/** Exclusão definitiva. */
export async function DELETE(request: Request, context: Context) {
  const { session, response } = await requireModerationSession('moderation.content');
  if (response || !session) return response;
  // Exclusão definitiva é só do administrador; a moderação usa apagar/ocultar, que é reversível.
  if (session.user.role !== 'ADMIN') return NextResponse.json({ error: 'A exclusão definitiva é só do administrador.' }, { status: 403 });
  const { kind: rawKind, id } = await context.params;
  const kind = parseKind(rawKind);
  const body = deleteSchema.safeParse(await request.json().catch(() => ({})) ?? {});
  if (!kind || !idSchema.safeParse(id).success || !body.success) return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  const result = await applyContentAction(kind, id, 'delete');
  if (!result.found) return NextResponse.json({ error: 'Conteúdo não encontrado.' }, { status: 404 });
  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: 'content.delete',
    targetType: kind === 'posts' ? 'community_post' : 'post_comment',
    targetIds: [id],
    reason: body.data.reason,
  });
  return NextResponse.json({ ok: true, images: 'images' in result ? result.images : undefined });
}
