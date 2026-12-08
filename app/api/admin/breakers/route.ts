import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { BREAKERS, BREAKER_GROUPS, BREAKER_REASON_MAX } from '@/lib/breakers-catalog';
import { checkBreaker, getBreakerStore, setBreakerState } from '@/lib/breakers';
import { prisma } from '@/lib/prisma';
import { consumeRateLimit } from '@/lib/rate-limit';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';

const changeSchema = z.object({
  key: z.string().min(1).max(80),
  paused: z.boolean(),
  reason: z.string().max(1000).optional().nullable(),
});

/** Admin > Disjuntores (só administrador raiz com SMS): lista o estado de cada disjuntor, sempre lido direto. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;

  const items = await Promise.all(
    BREAKERS.map(async (definition) => {
      const check = definition.essential ? null : await checkBreaker(definition.key, { fresh: true });
      return {
        key: definition.key,
        label: definition.label,
        group: definition.group,
        effect: definition.effect,
        essential: definition.essential,
        failMode: definition.failMode,
        paused: Boolean(check?.record?.paused),
        reason: check?.record?.paused ? check.record.reason : null,
        byId: check?.record?.byId ?? null,
        at: check?.record?.at ?? null,
        unreadable: Boolean(check?.unreadable),
      };
    }),
  );

  const ids = [...new Set(items.map((item) => item.byId).filter((id): id is string => Boolean(id)))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((user) => [user.id, user.name]));

  return NextResponse.json(
    {
      groups: BREAKER_GROUPS,
      storage: getBreakerStore().kind,
      reasonMax: BREAKER_REASON_MAX,
      breakers: items.map(({ byId, ...item }) => ({ ...item, byName: byId ? (names.get(byId) ?? null) : null })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Pausa ou religa um disjuntor. Motivo obrigatório ao pausar; essenciais são recusados no servidor. */
export async function POST(request: Request) {
  const { session, response } = await requireRootSession();
  if (response || !session) return response;

  const rate = await consumeRateLimit({ scope: 'admin:breakers', key: session.user.id, max: 60, windowMs: 60 * 60 * 1000 });
  if (!rate.allowed) return NextResponse.json({ error: 'Muitas alterações seguidas. Aguarde alguns minutos.' }, { status: 429 });

  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });

  const result = await setBreakerState({ key: parsed.data.key, paused: parsed.data.paused, reason: parsed.data.reason, actorId: session.user.id });
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });

  logAdminAction({
    actor: { id: session.user.id, role: 'ADMIN' },
    action: parsed.data.paused ? 'breaker.pause' : 'breaker.resume',
    targetType: 'breaker',
    targetIds: [parsed.data.key],
    reason: result.record.reason,
    meta: { paused: parsed.data.paused },
  });

  return NextResponse.json({ ok: true, key: parsed.data.key, paused: result.record.paused, at: result.record.at });
}
