/**
 * Crescimento da lista de interesse da landing: do primeiro cadastro até hoje, acumulado por dia.
 * Funções puras (sem banco), usadas pelo painel do admin.
 */

export type DayCount = { day: Date | string; count: number };
export type GrowthPoint = { date: string; total: number };

const dayKey = (value: Date | string) => (typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10));
const DAY_MS = 86_400_000;
const keyToTime = (key: string) => Date.parse(`${key}T00:00:00.000Z`);

/**
 * Série acumulada, um ponto por dia, do primeiro cadastro até hoje (ou o último cadastro, se for depois).
 * Com muitos dias, mantém no máximo `maxPoints` pontos: sempre o primeiro e o último (o total de hoje).
 */
export function buildGrowthSeries(rows: DayCount[], now: Date = new Date(), maxPoints = 90): GrowthPoint[] {
  if (!rows.length) return [];
  const perDay = new Map<string, number>();
  for (const row of rows) perDay.set(dayKey(row.day), (perDay.get(dayKey(row.day)) ?? 0) + Number(row.count));

  const keys = Array.from(perDay.keys()).sort();
  const first = keyToTime(keys[0]);
  const last = Math.max(keyToTime(dayKey(now)), keyToTime(keys[keys.length - 1]));

  const all: GrowthPoint[] = [];
  let total = 0;
  for (let time = first; time <= last; time += DAY_MS) {
    const key = new Date(time).toISOString().slice(0, 10);
    total += perDay.get(key) ?? 0;
    all.push({ date: key, total });
  }
  if (all.length <= maxPoints) return all;

  const step = Math.ceil((all.length - 1) / (maxPoints - 1));
  const sampled = all.filter((_, index) => index % step === 0);
  if (sampled[sampled.length - 1].date !== all[all.length - 1].date) sampled.push(all[all.length - 1]);
  return sampled;
}

/** Cadastros dos últimos `days` dias, contando hoje. */
export function recentCount(rows: DayCount[], days: number, now: Date = new Date()) {
  const from = keyToTime(dayKey(now)) - (days - 1) * DAY_MS;
  return rows.reduce((sum, row) => (keyToTime(dayKey(row.day)) >= from ? sum + Number(row.count) : sum), 0);
}
