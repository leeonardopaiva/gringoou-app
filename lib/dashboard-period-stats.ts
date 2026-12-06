import 'server-only';

import { prisma } from '@/lib/prisma';
import { PERIOD_DAYS, type PeriodCounts, type PeriodStatsData } from '@/lib/dashboard-periods';

/**
 * Quantos registros novos entraram em cada período do filtro do dashboard (janelas móveis até agora),
 * calculados de uma vez para a tela trocar de período sem nova consulta.
 */

type Row = Record<string, bigint | number | null>;

const emptyCounts = (): PeriodCounts => ({ 7: 0, 15: 0, 30: 0, 60: 0, 90: 0 });

/** Uma consulta por tabela, com um contador por período. `where` é fixo no código (nunca vem do usuário). */
async function countByPeriod(table: 'User' | 'Business' | 'Event' | 'CommunityPost' | 'Suggestion' | 'WaitlistEntry', where = 'TRUE'): Promise<PeriodCounts> {
  const columns = PERIOD_DAYS.map((days) => `count(*) FILTER (WHERE "createdAt" >= now() - interval '${days} days') AS d${days}`).join(', ');
  const [row] = await prisma.$queryRawUnsafe<Row[]>(`SELECT ${columns} FROM "${table}" WHERE ${where}`);
  const counts = emptyCounts();
  for (const days of PERIOD_DAYS) counts[days] = Number(row?.[`d${days}`] ?? 0);
  return counts;
}

export async function getPeriodStats(): Promise<PeriodStatsData> {
  const [users, businesses, events, posts, suggestions, waitlist, firstUser, firstWaitlist] = await Promise.all([
    countByPeriod('User'),
    countByPeriod('Business', `"status" = 'PUBLISHED'`),
    countByPeriod('Event', `"status" = 'PUBLISHED'`),
    countByPeriod('CommunityPost', `"status" = 'PUBLISHED'`),
    countByPeriod('Suggestion'),
    countByPeriod('WaitlistEntry'),
    prisma.user.aggregate({ _min: { createdAt: true } }),
    prisma.waitlistEntry.aggregate({ _min: { createdAt: true } }),
  ]);
  const firsts = [firstUser._min.createdAt, firstWaitlist._min.createdAt].filter((value): value is Date => Boolean(value));
  const first = firsts.length ? new Date(Math.min(...firsts.map((value) => value.getTime()))) : null;
  return { firstActivityAt: first ? first.toISOString() : null, users, businesses, events, posts, suggestions, waitlist };
}
