import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listContent } from '@/lib/content-moderation';
import { requireModerationSession } from '@/lib/require-moderation';

const querySchema = z.object({
  kind: z.enum(['posts', 'comments']).default('posts'),
  q: z.string().trim().max(120).optional(),
  author: z.string().trim().max(120).optional(),
  authorId: z.string().trim().max(64).optional(),
  status: z.enum(['PUBLISHED', 'PENDING_REVIEW', 'REMOVED', 'HIDDEN', 'VISIBLE']).optional(),
  reported: z.enum(['0', '1']).optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
  cursor: z.string().trim().max(64).optional(),
});

const clean = (value: string | null) => (value === null || value === '' ? undefined : value);

export async function GET(request: Request) {
  const { response } = await requireModerationSession('moderation.content');
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({
    kind: clean(params.get('kind')),
    q: clean(params.get('q')),
    author: clean(params.get('author')),
    authorId: clean(params.get('authorId')),
    status: clean(params.get('status')),
    reported: clean(params.get('reported')),
    days: clean(params.get('days')),
    cursor: clean(params.get('cursor')),
  });
  if (!parsed.success) return NextResponse.json({ error: 'Filtro inválido.' }, { status: 400 });

  const { reported, ...query } = parsed.data;
  const result = await listContent({ ...query, reportedOnly: reported === '1' });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
