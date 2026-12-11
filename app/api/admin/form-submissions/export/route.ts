import { NextResponse } from 'next/server';
import { logAdminAction } from '@/lib/admin-audit';
import { exportSubmissionsCsv } from '@/lib/form-submission-admin';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

/** CSV das entradas (somente ADMIN). Respeita os filtros da tela; células que começam com = + - @ ganham apóstrofo. */
export async function GET(request: Request) {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const { searchParams } = new URL(request.url);
  const { csv, total } = await exportSubmissionsCsv({
    formKey: searchParams.get('form'),
    source: searchParams.get('source'),
    status: searchParams.get('status'),
    notifyFailed: searchParams.get('notifyFailed') === '1',
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    search: searchParams.get('q'),
  });

  logAdminAction({ actor: { id: session.user.id, role: 'ADMIN' }, action: 'form_submission.export', targetType: 'form_submission', meta: { count: total } });

  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="entradas-de-formularios-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
