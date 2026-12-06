import { NextResponse } from 'next/server';
import { SuspensionError, suspendUser, unsuspendUser } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

type Context = { params: Promise<{ userId: string }> };

const MESSAGES: Record<SuspensionError['code'], { error: string; status: number }> = {
  NOT_FOUND: { error: 'Usuário não encontrado.', status: 404 },
  SELF: { error: 'Você não pode bloquear a própria conta.', status: 400 },
  PROTECTED: { error: 'Este usuário não pode ser bloqueado por você.', status: 403 },
};

const fail = (error: unknown) => {
  if (error instanceof SuspensionError) return NextResponse.json({ error: MESSAGES[error.code].error }, { status: MESSAGES[error.code].status });
  throw error;
};

/** Bloqueia o usuário na plataforma. Corpo opcional: { reason, removeContent }. */
export async function POST(request: Request, context: Context) {
  const { session, response } = await requireModerationSession();
  if (response || !session) return response;
  const { userId } = await context.params;
  const body = await request.json().catch(() => ({})) as { reason?: string; removeContent?: boolean };
  try {
    const removed = await suspendUser({ id: session.user.id, role: session.user.role }, userId, { reason: body.reason, removeContent: body.removeContent === true });
    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    return fail(error);
  }
}

/** Desbloqueia o usuário. */
export async function DELETE(_request: Request, context: Context) {
  const { session, response } = await requireModerationSession();
  if (response || !session) return response;
  const { userId } = await context.params;
  try {
    await unsuspendUser({ id: session.user.id, role: session.user.role }, userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
