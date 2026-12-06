import { NextResponse } from 'next/server';
import { applyContentAction, type ContentAction, type ContentKind } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

type Context = { params: Promise<{ kind: string; id: string }> };

const ACTIONS: Record<ContentKind, ContentAction[]> = { posts: ['remove', 'restore'], comments: ['hide', 'unhide'] };
const parseKind = (value: string): ContentKind | null => (value === 'posts' || value === 'comments' ? value : null);

/** Apagar/ocultar (reversível) ou restaurar, por PATCH { action }. */
export async function PATCH(request: Request, context: Context) {
  const { response } = await requireModerationSession();
  if (response) return response;
  const { kind: rawKind, id } = await context.params;
  const kind = parseKind(rawKind);
  const body = await request.json().catch(() => null) as { action?: ContentAction } | null;
  if (!kind || !body?.action || !ACTIONS[kind].includes(body.action)) return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  const result = await applyContentAction(kind, id, body.action);
  if (!result.found) return NextResponse.json({ error: 'Conteúdo não encontrado.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Exclusão definitiva. */
export async function DELETE(_request: Request, context: Context) {
  const { response } = await requireModerationSession();
  if (response) return response;
  const { kind: rawKind, id } = await context.params;
  const kind = parseKind(rawKind);
  if (!kind) return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  const result = await applyContentAction(kind, id, 'delete');
  if (!result.found) return NextResponse.json({ error: 'Conteúdo não encontrado.' }, { status: 404 });
  return NextResponse.json({ ok: true, images: 'images' in result ? result.images : undefined });
}
