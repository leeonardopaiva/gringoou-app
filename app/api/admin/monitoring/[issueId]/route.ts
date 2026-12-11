import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildDiagnostic, getIssueDetail, SENTRY_ERROR_MESSAGES, SentryError } from '@/lib/sentry-api';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';
type Context = { params: Promise<{ issueId: string }> };

/** Detalhe sanitizado de um incidente, o diagnóstico para copiar e os relatos vinculados. */
export async function GET(request: Request, context: Context) {
  const { response } = await requireRootSession();
  if (response) return response;
  const { issueId } = await context.params;
  try {
    const detail = await getIssueDetail(issueId, new URL(request.url).searchParams.get('environment') || undefined);
    const reports = await prisma.suggestion.findMany({
      where: { sentryIssueId: { in: [issueId, detail.incident.shortId] } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, category: true, status: true, title: true, createdAt: true },
    });
    return NextResponse.json({ available: true, detail, reports, diagnostic: buildDiagnostic(detail, reports) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof SentryError)) throw error;
    return NextResponse.json({ available: false, code: error.code, message: SENTRY_ERROR_MESSAGES[error.code] }, { status: error.code === 'not_found' ? 404 : 200 });
  }
}
