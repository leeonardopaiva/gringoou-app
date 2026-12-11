import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { SuspensionError, suspendUser, unsuspendUser } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

type Context = { params: Promise<{ userId: string }> };

const MESSAGES: Record<SuspensionError['code'], { error: string; status: number }> = {
  NOT_FOUND: { error: 'Usuário não encontrado.', status: 404 },
  SELF: { error: 'Você não pode suspender o próprio acesso.', status: 400 },
  PROTECTED: { error: 'O acesso deste usuário não pode ser suspenso por você.', status: 403 },
};

const bodySchema = z.object({
  reason: z.string().trim().max(300).optional(),
  removeContent: z.boolean().optional(),
});
const idSchema = z.string().trim().min(1).max(64);

const fail = (error: unknown) => {
  if (error instanceof SuspensionError) return NextResponse.json({ error: MESSAGES[error.code].error }, { status: MESSAGES[error.code].status });
  throw error;
};

/** Suspende o acesso do usuário (login e sessão). Corpo opcional: { reason, removeContent }. */
export async function POST(request: Request, context: Context) {
  const { session, response } = await requireModerationSession('users.suspend');
  if (response || !session) return response;
  const { userId } = await context.params;
  if (!idSchema.safeParse(userId).success) return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  const raw = await request.json().catch(() => ({}));
  const body = bodySchema.safeParse(raw ?? {});
  if (!body.success) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  try {
    const removed = await suspendUser({ id: session.user.id, role: session.user.role }, userId, { reason: body.data.reason, removeContent: body.data.removeContent === true });
    logAdminAction({
      actor: { id: session.user.id, role: session.user.role },
      action: 'user.suspend',
      targetType: 'user',
      targetIds: [userId],
      reason: body.data.reason,
      meta: { removeContent: body.data.removeContent === true, posts: removed.posts, comments: removed.comments },
    });
    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    return fail(error);
  }
}

/** Reativa o acesso do usuário. */
export async function DELETE(_request: Request, context: Context) {
  const { session, response } = await requireModerationSession('users.suspend');
  if (response || !session) return response;
  const { userId } = await context.params;
  if (!idSchema.safeParse(userId).success) return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  try {
    await unsuspendUser({ id: session.user.id, role: session.user.role }, userId);
    logAdminAction({ actor: { id: session.user.id, role: session.user.role }, action: 'user.unsuspend', targetType: 'user', targetIds: [userId] });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
