import { NextResponse } from 'next/server';
import { listIssues, SENTRY_ERROR_MESSAGES, SentryError } from '@/lib/sentry-api';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';

/** Incidentes agrupados pelo Sentry. Falha do Sentry vira um estado na tela, nunca um erro do app. */
export async function GET(request: Request) {
  const { response } = await requireRootSession();
  if (response) return response;
  const params = new URL(request.url).searchParams;
  const value = (name: string) => params.get(name)?.slice(0, 80) || undefined;
  try {
    const result = await listIssues({
      period: value('period'), environment: value('environment'), status: value('status'), level: value('level'),
      priority: value('priority'), project: value('project'), sort: value('sort'), cursor: value('cursor'), refresh: params.get('refresh') === '1',
    });
    return NextResponse.json({ available: true, ...result, warning: result.error ? SENTRY_ERROR_MESSAGES[result.error] : null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof SentryError)) throw error;
    return NextResponse.json({ available: false, code: error.code, message: SENTRY_ERROR_MESSAGES[error.code] }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
