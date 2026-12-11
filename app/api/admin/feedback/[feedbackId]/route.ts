import { FeedbackPriority, SuggestionStatus, UserRole } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import { requireRootSession } from '@/lib/root-admin';
import { crossOriginBlock } from '@/lib/same-origin';

export const runtime = 'nodejs';
type Context = { params: Promise<{ feedbackId: string }> };

const optional = (schema: z.ZodString) => z.preprocess((value) => (value === '' ? null : value), schema.nullable().optional());
const bodySchema = z.object({
  status: z.nativeEnum(SuggestionStatus).optional(),
  priority: z.nativeEnum(FeedbackPriority).optional(),
  assigneeId: optional(z.string().max(64)),
  internalNotes: optional(z.string().max(4000)),
  duplicateOfId: optional(z.string().max(64)),
  sentryIssueId: optional(z.string().regex(/^(\d{1,20}|[A-Z0-9][A-Z0-9_-]{1,60})$/, 'Informe o número ou o código do incidente no Sentry.')),
}).strict();

export async function PATCH(request: Request, context: Context) {
  const { session, response } = await requireRootSession();
  if (response || !session) return response;
  const foreign = crossOriginBlock(request);
  if (foreign) return foreign;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  const { feedbackId } = await context.params;
  const current = await prisma.suggestion.findUnique({ where: { id: feedbackId } });
  if (!current) return NextResponse.json({ error: 'Relato não encontrado.' }, { status: 404 });

  const data = parsed.data;
  if (data.assigneeId && !(await prisma.user.findFirst({ where: { id: data.assigneeId, role: UserRole.ADMIN }, select: { id: true } }))) {
    return NextResponse.json({ error: 'O responsável precisa ser um administrador.' }, { status: 400 });
  }
  if (data.duplicateOfId && (data.duplicateOfId === feedbackId || !(await prisma.suggestion.findUnique({ where: { id: data.duplicateOfId }, select: { id: true } })))) {
    return NextResponse.json({ error: 'Relato original não encontrado.' }, { status: 400 });
  }
  const changed = (Object.keys(data) as Array<keyof typeof data>).filter((key) => data[key] !== undefined && data[key] !== current[key]);
  if (!changed.length) return NextResponse.json({ ok: true });

  await prisma.suggestion.update({ where: { id: feedbackId }, data });
  // O texto das observações não vai para o histórico: só o nome do campo que mudou.
  await logAdminAction({
    actor: { id: session.user.id, role: 'ADMIN' },
    action: changed.includes('sentryIssueId') ? 'feedback.link_incident' : 'feedback.update',
    targetType: 'feedback',
    targetIds: [feedbackId],
    meta: {
      fields: changed.join(','),
      ...(changed.includes('status') ? { statusFrom: current.status, statusTo: data.status! } : {}),
      ...(changed.includes('priority') ? { priorityFrom: current.priority, priorityTo: data.priority! } : {}),
    },
  });
  return NextResponse.json({ ok: true });
}
