import { NextResponse } from 'next/server';
import { logAdminAction } from '@/lib/admin-audit';
import { notifyContactSubmission } from '@/lib/contact-notify';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

/** Reenvia o aviso por e-mail de uma mensagem do Fale conosco já gravada. Ação explícita do admin: vale mesmo com o disjuntor pausado. */
export async function POST(_request: Request, { params }: RouteContext) {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const { id } = await params;
  const submission = await prisma.formSubmission.findUnique({ where: { id }, select: { formKey: true } });
  if (!submission) return NextResponse.json({ error: 'Entrada não encontrada.' }, { status: 404 });
  if (submission.formKey !== 'contact') {
    return NextResponse.json({ error: 'Só mensagens do Fale conosco têm aviso por e-mail.' }, { status: 400 });
  }

  const result = await notifyContactSubmission(id);
  logAdminAction({ actor: { id: session.user.id, role: 'ADMIN' }, action: 'form_submission.resend', targetType: 'form_submission', targetIds: [id], meta: { ok: result.ok } });

  if (!result.ok) return NextResponse.json({ error: 'Não foi possível enviar o aviso agora. A mensagem continua gravada.' }, { status: 502 });
  return NextResponse.json({ ok: true });
}
