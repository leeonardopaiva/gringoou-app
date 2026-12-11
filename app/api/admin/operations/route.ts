import { NextResponse } from 'next/server';
import { BREAKERS } from '@/lib/breakers-catalog';
import { checkBreaker } from '@/lib/breakers';
import { getIntegrationStates } from '@/lib/integrations';
import { MANAGED_PROVIDERS } from '@/lib/integrations-vault/providers';
import { describeIntegration } from '@/lib/integrations-vault/store';
import { prisma } from '@/lib/prisma';
import { listIssues, SENTRY_ERROR_MESSAGES, SentryError } from '@/lib/sentry-api';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';

/** Visão geral: só o que tem fonte real e pede alguma ação. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;

  const monitoring = listIssues({ priority: 'high' })
    .then((result) => ({ available: true as const, incidents: result.incidents.slice(0, 5), fetchedAt: result.fetchedAt, stale: result.stale }))
    .catch((error) => {
      if (!(error instanceof SentryError)) throw error;
      return { available: false as const, message: SENTRY_ERROR_MESSAGES[error.code] };
    });

  const [paused, managed, newFeedback, openFeedback, actions, policy, sentry] = await Promise.all([
    Promise.all(BREAKERS.filter((item) => !item.essential).map(async (item) => ({ item, check: await checkBreaker(item.key, { fresh: true }) }))),
    Promise.all(MANAGED_PROVIDERS.map(describeIntegration)),
    prisma.suggestion.count({ where: { status: 'NEW' } }),
    prisma.suggestion.count({ where: { status: 'IN_PROGRESS' } }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, action: true, targetType: true, result: true, createdAt: true } }),
    prisma.accessPolicyRevision.findFirst({ orderBy: { version: 'desc' }, select: { version: true, createdAt: true, note: true } }),
    monitoring,
  ]);
  const states = getIntegrationStates();

  return NextResponse.json(
    {
      pausedFeatures: paused.filter(({ check }) => check.open).map(({ item }) => ({ key: item.key, label: item.label })),
      integrations: {
        configured: states.filter((item) => item.status === 'configured').length,
        total: states.length,
        attention: states.filter((item) => item.status === 'partial').map((item) => item.name),
        pendingValidation: managed.filter((item) => item.candidate).map((item) => item.name),
        failing: managed.filter((item) => item.source === 'error' || item.lastTestOk === false).map((item) => item.name),
      },
      feedback: { new: newFeedback, inProgress: openFeedback },
      lastPolicy: policy ? { version: policy.version, at: policy.createdAt.toISOString(), note: policy.note } : null,
      recentActions: actions.map(({ createdAt, ...item }) => ({ ...item, at: createdAt.toISOString() })),
      monitoring: sentry,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
