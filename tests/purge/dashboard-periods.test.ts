import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeUser, prisma, uid, wipeAll } from './support/fixtures.ts';
import { availablePeriods, dataAgeDays, defaultPeriod } from '@/lib/dashboard-periods';
import { getPeriodStats } from '@/lib/dashboard-period-stats';

const now = new Date('2026-12-06T12:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
// O banco e getPeriodStats usam o relógio real: os testes com banco contam os dias a partir de agora, não de uma data fixa.
const daysAgoFromNow = (days: number) => new Date(Date.now() - days * 86_400_000);

describe('filtro de período do dashboard', () => {
  test('só mostra períodos que cabem na idade dos dados', () => {
    assert.deepEqual(availablePeriods(null, now), []);
    assert.deepEqual(availablePeriods(daysAgo(3), now), []);
    assert.deepEqual(availablePeriods(daysAgo(7), now), [7]);
    assert.deepEqual(availablePeriods(daysAgo(29), now), [7, 15]);
    assert.deepEqual(availablePeriods(daysAgo(45), now), [7, 15, 30]);
    assert.deepEqual(availablePeriods(daysAgo(400), now), [7, 15, 30, 60, 90]);
    assert.equal(dataAgeDays('invalid', now), 0);
  });

  test('padrão é 30 dias quando existe; senão o maior; sem períodos, nenhum', () => {
    assert.equal(defaultPeriod([]), null);
    assert.equal(defaultPeriod([7, 15]), 15);
    assert.equal(defaultPeriod([7, 15, 30, 60]), 30);
  });
});

describe('contagem por período (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('conta janelas móveis e informa o primeiro registro', async () => {
    assert.equal((await getPeriodStats()).firstActivityAt, null);
    await makeUser();
    await makeUser({ createdAt: daysAgoFromNow(10) });
    await makeUser({ createdAt: daysAgoFromNow(40) });
    await prisma.waitlistEntry.create({ data: { email: `w${uid()}@example.com`, createdAt: daysAgoFromNow(100) } });
    const stats = await getPeriodStats();
    assert.deepEqual(stats.users, { 7: 1, 15: 2, 30: 2, 60: 3, 90: 3 });
    assert.deepEqual(stats.waitlist, { 7: 0, 15: 0, 30: 0, 60: 0, 90: 0 });
    const age = (Date.now() - new Date(stats.firstActivityAt!).getTime()) / 86_400_000;
    assert.ok(age > 99 && age < 101);
  });
});
