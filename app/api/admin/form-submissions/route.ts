import { NextResponse } from 'next/server';
import { listSubmissions } from '@/lib/form-submission-admin';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

/** Caixa de entrada dos formulários públicos (somente ADMIN com a confirmação por SMS, como o resto do painel). */
export async function GET(request: Request) {
  const { response } = await requireAdminSession('invites.manage');
  if (response) return response;

  const { searchParams } = new URL(request.url);
  const page = Number(searchParams.get('page') ?? '1');
  const result = await listSubmissions({
    formKey: searchParams.get('form'),
    source: searchParams.get('source'),
    status: searchParams.get('status'),
    notifyFailed: searchParams.get('notifyFailed') === '1',
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    search: searchParams.get('q'),
    page: Number.isFinite(page) ? page : 1,
  });

  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
