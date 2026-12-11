import { NextResponse } from 'next/server';
import { countNewSubmissions } from '@/lib/form-submission-admin';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

/** Quantas submissões NOVAS aguardam tratamento (contador do menu do painel). */
export async function GET() {
  const { response } = await requireAdminSession('invites.manage');
  if (response) return response;

  return NextResponse.json({ newCount: await countNewSubmissions() }, { headers: { 'Cache-Control': 'no-store' } });
}
