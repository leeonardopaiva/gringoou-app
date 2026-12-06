/**
 * Períodos do filtro do dashboard do admin. Sem dependências de servidor: a rota e a tela usam as mesmas regras.
 * Só aparecem períodos que "existem": os que cabem na idade dos dados (do primeiro cadastro até hoje).
 */

export const PERIOD_DAYS = [7, 15, 30, 60, 90] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];
export type PeriodCounts = Record<PeriodDays, number>;

/** Novos registros por período (janelas móveis até agora) e a data do primeiro registro. */
export type PeriodStatsData = {
  firstActivityAt: string | null;
  users: PeriodCounts;
  businesses: PeriodCounts;
  events: PeriodCounts;
  posts: PeriodCounts;
  suggestions: PeriodCounts;
  waitlist: PeriodCounts;
};

const DAY_MS = 86_400_000;

/** Dias completos desde o primeiro registro (0 se não houver nada). */
export function dataAgeDays(firstActivityAt: string | Date | null | undefined, now: Date = new Date()) {
  if (!firstActivityAt) return 0;
  const time = new Date(firstActivityAt).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
}

/** Períodos que cabem na idade dos dados. Um período de 30 dias só aparece quando já existem 30 dias de dados. */
export function availablePeriods(firstActivityAt: string | Date | null | undefined, now: Date = new Date()): PeriodDays[] {
  const age = dataAgeDays(firstActivityAt, now);
  return PERIOD_DAYS.filter((days) => days <= age);
}

/** Período inicial: 30 dias quando existir; senão o maior que existe. Sem nenhum, não há filtro (valores desde o início). */
export function defaultPeriod(available: PeriodDays[]): PeriodDays | null {
  if (!available.length) return null;
  return available.includes(30) ? 30 : available[available.length - 1];
}
