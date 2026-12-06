import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildGrowthSeries, recentCount } from '@/lib/waitlist-growth';

const today = new Date('2026-12-06T15:00:00.000Z');

describe('crescimento da lista de interesse', () => {
  test('acumula por dia, preenche os dias sem cadastro e termina hoje com o total', () => {
    const series = buildGrowthSeries([
      { day: new Date('2026-12-01T00:00:00.000Z'), count: 3 },
      { day: new Date('2026-12-04T00:00:00.000Z'), count: 2 },
      { day: new Date('2026-12-06T00:00:00.000Z'), count: 5 },
    ], today);
    assert.deepEqual(series.map((point) => point.total), [3, 3, 3, 5, 5, 10]);
    assert.equal(series[0].date, '2026-12-01');
    assert.equal(series[series.length - 1].date, '2026-12-06');
  });

  test('sem cadastros não há série; cadastro antigo estende a linha até hoje', () => {
    assert.deepEqual(buildGrowthSeries([], today), []);
    const series = buildGrowthSeries([{ day: '2026-12-04', count: 4 }], today);
    assert.deepEqual(series, [{ date: '2026-12-04', total: 4 }, { date: '2026-12-05', total: 4 }, { date: '2026-12-06', total: 4 }]);
  });

  test('muitos dias são reduzidos, mas o primeiro e o último ponto ficam, e o total final não muda', () => {
    const series = buildGrowthSeries([{ day: '2025-01-01', count: 1 }, { day: '2026-12-06', count: 9 }], today, 60);
    assert.ok(series.length <= 61);
    assert.equal(series[0].date, '2025-01-01');
    assert.equal(series[series.length - 1].date, '2026-12-06');
    assert.equal(series[series.length - 1].total, 10);
  });

  test('conta os últimos dias incluindo hoje', () => {
    const rows = [{ day: '2026-12-06', count: 2 }, { day: '2026-12-01', count: 3 }, { day: '2026-11-20', count: 4 }];
    assert.equal(recentCount(rows, 7, today), 5);
    assert.equal(recentCount(rows, 30, today), 9);
  });
});
