import { NextResponse } from 'next/server';
import { logAdminAction } from '@/lib/admin-audit';
import { getSubmission, updateSubmission } from '@/lib/form-submission-admin';
import { SUBMISSION_NOTE_MAX, SUBMISSION_STATUSES, type SubmissionStatus } from '@/lib/form-submission-shared';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { response } = await requireAdminSession('invites.manage');
  if (response) return response;

  const { id } = await params;
  const submission = await getSubmission(id);
  if (!submission) return NextResponse.json({ error: 'Entrada não encontrada.' }, { status: 404 });
  return NextResponse.json({ submission }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Marca como em andamento, tratada, spam (ou volta para nova) e/ou grava a nota interna. */
export async function PATCH(request: Request, { params }: RouteContext) {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { status?: unknown; note?: unknown } | null;
  const status = SUBMISSION_STATUSES.find((item) => item === body?.status) as SubmissionStatus | undefined;
  const note = typeof body?.note === 'string' ? body.note : undefined;

  if (body?.status !== undefined && !status) return NextResponse.json({ error: 'Status inválido.' }, { status: 400 });
  if (note !== undefined && note.length > SUBMISSION_NOTE_MAX) {
    return NextResponse.json({ error: `A nota pode ter até ${SUBMISSION_NOTE_MAX} caracteres.` }, { status: 400 });
  }
  if (!status && note === undefined) return NextResponse.json({ error: 'Nada para atualizar.' }, { status: 400 });

  const updated = await updateSubmission(id, session.user.id, { status, note });
  if (!updated) return NextResponse.json({ error: 'Entrada não encontrada.' }, { status: 404 });

  logAdminAction({
    actor: { id: session.user.id, role: 'ADMIN' },
    action: status ? 'form_submission.status' : 'form_submission.note',
    targetType: 'form_submission',
    targetIds: [id],
    ...(status ? { meta: { status } } : {}),
  });

  return NextResponse.json({ ok: true });
}
