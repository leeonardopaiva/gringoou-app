import { NextResponse } from 'next/server';
import { listContent, type ContentKind } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

export async function GET(request: Request) {
  const { response } = await requireModerationSession();
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const kind: ContentKind = params.get('kind') === 'comments' ? 'comments' : 'posts';
  const days = Number(params.get('days'));
  const result = await listContent({
    kind,
    q: params.get('q')?.slice(0, 120) ?? undefined,
    author: params.get('author')?.slice(0, 120) ?? undefined,
    authorId: params.get('authorId') ?? undefined,
    status: params.get('status') ?? undefined,
    reportedOnly: params.get('reported') === '1',
    days: Number.isFinite(days) && days > 0 ? Math.min(days, 3650) : undefined,
    cursor: params.get('cursor') ?? undefined,
  });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
