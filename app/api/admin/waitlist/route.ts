import { NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/require-admin';
import { parseWaitlistScope } from '@/lib/invites';
import { listWaitlistWithSources } from '@/lib/waitlist-admin';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { response } = await requireAdminSession('invites.manage');
  if (response) return response;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') || undefined;
  const search = searchParams.get('q') || undefined;
  const country = searchParams.get('country') || undefined;
  const source = searchParams.get('source') || undefined;
  const page = Number(searchParams.get('page') ?? '1');

  const result = await listWaitlistWithSources({
    search,
    country,
    source,
    scope: parseWaitlistScope(searchParams.get('scope')),
    status: (status as 'PENDING' | 'INVITED' | 'ACTIVE') || undefined,
    page: Number.isFinite(page) ? page : 1,
  });

  return NextResponse.json(result);
}
