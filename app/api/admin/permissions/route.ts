import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { PERMISSIONS, ROLE_KEYS, ROLE_LABELS, sanitizeDenials } from '@/lib/authz/catalog';
import { getCurrentPolicy, savePolicy } from '@/lib/authz/policy';
import { prisma } from '@/lib/prisma';
import { consumeRateLimit } from '@/lib/rate-limit';
import { requireRootSession } from '@/lib/root-admin';
import { crossOriginBlock } from '@/lib/same-origin';

export const runtime = 'nodejs';

/** Matriz de permissões, quantas contas cada perfil tem (impacto) e o histórico de versões. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;

  const [policy, counts, revisions] = await Promise.all([
    getCurrentPolicy(),
    prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
    prisma.accessPolicyRevision.findMany({ orderBy: { version: 'desc' }, take: 30 }),
  ]);
  const ids = [...new Set(revisions.map((item) => item.actorId))];
  const names = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]));

  return NextResponse.json(
    {
      version: policy.version,
      denials: policy.denials,
      roles: ROLE_KEYS.map((key) => ({ key, label: ROLE_LABELS[key], users: counts.find((item) => item.role === key)?._count._all ?? 0 })),
      permissions: PERMISSIONS,
      history: revisions.map((item) => ({
        version: item.version,
        at: item.createdAt.toISOString(),
        by: names.get(item.actorId) ?? null,
        note: item.note,
        changes: item.changes,
        denials: sanitizeDenials(item.denials),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const bodySchema = z.object({
  denials: z.record(z.string(), z.array(z.string().max(80)).max(100)),
  expectedVersion: z.number().int().min(0),
  note: z.string().max(300).optional().nullable(),
});

/** Publica uma nova versão da política. Restaurar uma versão antiga é publicar de novo o conteúdo dela. */
export async function POST(request: Request) {
  const { session, response } = await requireRootSession();
  if (response || !session) return response;
  const foreign = crossOriginBlock(request);
  if (foreign) return foreign;

  const rate = await consumeRateLimit({ scope: 'admin:permissions', key: session.user.id, max: 60, windowMs: 60 * 60 * 1000 });
  if (!rate.allowed) return NextResponse.json({ error: 'Muitas alterações seguidas. Aguarde alguns minutos.' }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });

  const result = await savePolicy({ ...parsed.data, actorId: session.user.id });
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });

  await logAdminAction({
    actor: { id: session.user.id, role: 'ADMIN' },
    action: 'permissions.update',
    targetType: 'policy',
    targetIds: result.changes.map((change) => `${change.role}:${change.permission}:${change.effect}`),
    reason: parsed.data.note,
    meta: { version: result.version },
  });
  return NextResponse.json({ ok: true, version: result.version });
}
