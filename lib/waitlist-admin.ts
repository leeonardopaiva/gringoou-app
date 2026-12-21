import 'server-only';

import { Prisma, type WaitlistStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { listWaitlistCountries, waitlistScopeWhere, type WaitlistScope } from '@/lib/invites';
import { WAITLIST_SOURCES } from '@/lib/form-submission-shared';

/** Filtro de origem da lista de espera: uma landing, "sem origem" (entradas antigas) ou nenhum filtro. */
export const NO_SOURCE = '__none__';

export type WaitlistAdminFilters = {
  search?: string | null;
  status?: WaitlistStatus | null;
  /** Nome do país como gravado; "__none__" filtra quem não informou. */
  country?: string | null;
  /** "community", "business" ou "__none__" (origem não registrada). */
  source?: string | null;
  /** "br" ou "external"; sem valor, todos. */
  scope?: WaitlistScope | null;
  page?: number;
  pageSize?: number;
};

const baseWhere = (filters: Omit<WaitlistAdminFilters, 'source'>): Prisma.WaitlistEntryWhereInput => ({
  ...(filters.scope ? { AND: [waitlistScopeWhere(filters.scope)] } : {}),
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.country ? { country: filters.country === '__none__' ? null : filters.country } : {}),
  ...(filters.search
    ? {
        OR: [
          { email: { contains: filters.search.toLowerCase(), mode: 'insensitive' as const } },
          { name: { contains: filters.search, mode: 'insensitive' as const } },
        ],
      }
    : {}),
});

const sourceWhere = (source: string | null | undefined): Prisma.WaitlistEntryWhereInput => {
  if (source === NO_SOURCE) return { sources: { isEmpty: true } };
  if (source && (WAITLIST_SOURCES as readonly string[]).includes(source)) return { sources: { has: source } };
  return {};
};

/** Número sequencial estável (1 = o mais antigo), o mesmo que a lista de espera já mostra. */
async function sequenceNumbers(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.$queryRaw<Array<{ id: string; rn: bigint }>>(
    Prisma.sql`
      SELECT id, rn FROM (
        SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn FROM "WaitlistEntry"
      ) numbered
      WHERE id IN (${Prisma.join(ids)})
    `,
  );
  return new Map(rows.map((row) => [row.id, Number(row.rn)]));
}

/** Mesma lista de antes, agora com a origem de cada pessoa e as contagens por origem (respeitando os outros filtros). */
export async function listWaitlistWithSources(filters: WaitlistAdminFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const base = baseWhere(filters);
  const where: Prisma.WaitlistEntryWhereInput = { AND: [base, sourceWhere(filters.source)] };

  const [entries, total, all, community, business, none, countries] = await Promise.all([
    prisma.waitlistEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        email: true,
        name: true,
        country: true,
        status: true,
        sources: true,
        invitedAt: true,
        createdAt: true,
        invites: { select: { id: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    }),
    prisma.waitlistEntry.count({ where }),
    prisma.waitlistEntry.count({ where: base }),
    prisma.waitlistEntry.count({ where: { AND: [base, sourceWhere('community')] } }),
    prisma.waitlistEntry.count({ where: { AND: [base, sourceWhere('business')] } }),
    prisma.waitlistEntry.count({ where: { AND: [base, sourceWhere(NO_SOURCE)] } }),
    listWaitlistCountries(),
  ]);

  const numbers = await sequenceNumbers(entries.map((entry) => entry.id));

  return {
    entries: entries.map((entry) => ({ ...entry, sources: entry.sources ?? [], number: numbers.get(entry.id) ?? null })),
    total,
    page,
    pageSize,
    countries,
    overallTotal: countries.reduce((sum, item) => sum + item.count, 0),
    sourceCounts: { all, community, business, none },
  };
}
