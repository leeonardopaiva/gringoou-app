import { NextResponse } from 'next/server';
import { BREAKERS } from '@/lib/breakers-catalog';
import { checkBreaker } from '@/lib/breakers';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

/** Para o aviso no topo do admin: só os nomes do que está pausado (qualquer administrador com SMS). */
export async function GET() {
  const { response } = await requireAdminSession();
  if (response) return response;

  const checks = await Promise.all(BREAKERS.filter((item) => !item.essential).map(async (item) => ({ item, check: await checkBreaker(item.key, { fresh: true }) })));
  const paused = checks.filter(({ check }) => check.open).map(({ item }) => ({ key: item.key, label: item.label }));
  return NextResponse.json({ paused }, { headers: { 'Cache-Control': 'no-store' } });
}
