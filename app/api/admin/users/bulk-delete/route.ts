import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { PurgeBlockedError } from '@/lib/ads/checkout-closing';
import { logAdminAction } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/require-admin';
import { BULK_DELETE_MAX_USERS } from '@/lib/admin-purge-limits';
import { purgeManifestSchema, purgeErrorResponse } from '@/lib/admin-purge-request';
import { PURGE_ERRORS, previewUserPurge, purgeUser } from '@/lib/user-purge';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_PER_REQUEST = BULK_DELETE_MAX_USERS;
/**
 * Depois deste tempo a rota não começa outro usuário e devolve os que faltam, para a tela continuar em
 * uma nova chamada. A folga até maxDuration (60 s) cobre a conferência e a transação do último (até 40 s).
 */
const START_BUDGET_MS = 10_000;

const bulkSchema = z.object({
  userIds: z.array(z.string().cuid()).min(1).max(MAX_PER_REQUEST),
  transferToUserId: z.string().cuid().optional(),
  deleteOwnedContent: z.boolean().default(false),
  /** Negócios com outro dono que também devem ser apagados. */
  deleteBusinessIds: z.array(z.string().cuid()).max(500).default([]),
  confirmTestPayments: z.boolean().default(false),
  /** Lista do que a prévia mostrou. Obrigatória para excluir: a exclusão recusa apagar algo que não esteja nela. */
  expected: purgeManifestSchema.optional(),
  /** Texto digitado pelo admin: "EXCLUIR <quantidade>". */
  confirmation: z.string().trim().optional(),
  /** Motivo digitado por quem exclui; vai para o registro de auditoria (sem dados pessoais). */
  reason: z.string().trim().max(300).optional(),
  /** Só analisa o impacto, sem excluir nada. */
  dryRun: z.boolean().optional(),
});

const ERRORS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PURGE_ERRORS).map(([code, value]) => [code, value.message])),
  DATA_LOSS_ACKNOWLEDGEMENT_REQUIRED: 'Confirme que os conteúdos vinculados podem ser excluídos.',
};

/**
 * Exclusão de vários usuários de uma vez, com a mesma função da exclusão individual (lib/user-purge.ts):
 * cada usuário é excluído em sua própria transação e o resultado vem por pessoa, então uma falha não
 * desfaz as outras. Administradores selecionados ficam de fora.
 */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const { session, response } = await requireAdminSession('users.delete');
  if (response) return response;
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }

  const parsed = bulkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: `Selecione de 1 a ${MAX_PER_REQUEST} usuários e revise as opções.` }, { status: 400 });
  }
  const input = parsed.data;
  const ids = Array.from(new Set(input.userIds));

  if (ids.includes(session.user.id)) {
    return NextResponse.json({ error: 'Você não pode excluir a própria conta. Tire você da seleção.' }, { status: 400 });
  }
  if (input.transferToUserId && ids.includes(input.transferToUserId)) {
    return NextResponse.json({ error: 'Quem recebe os dados não pode estar entre os usuários excluídos.' }, { status: 400 });
  }

  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, username: true, email: true, role: true } });
  if (users.length === 0) return NextResponse.json({ error: 'Nenhum dos usuários selecionados foi encontrado.' }, { status: 404 });

  if (input.dryRun) {
    try {
      const [preview, transferCandidates] = await Promise.all([
        previewUserPurge(users.map((user) => user.id), input.deleteBusinessIds, input.transferToUserId),
        prisma.user.findMany({
          where: { id: { notIn: ids } },
          orderBy: [{ name: 'asc' }, { email: 'asc' }],
          take: 200,
          select: { id: true, name: true, username: true, email: true },
        }),
      ]);
      return NextResponse.json({ preview, transferCandidates });
    } catch (error) {
      const mapped = purgeErrorResponse(error);
      if (mapped) return mapped;
      throw error;
    }
  }

  const eligible = users.filter((user) => user.role !== 'ADMIN');
  if (eligible.length === 0) {
    return NextResponse.json({ error: PURGE_ERRORS.ADMIN_PROTECTED.message }, { status: 409 });
  }
  if (input.confirmation !== `EXCLUIR ${eligible.length}`) {
    return NextResponse.json({ error: `Digite EXCLUIR ${eligible.length} para confirmar.` }, { status: 400 });
  }
  if (!input.deleteOwnedContent) {
    return NextResponse.json({ error: ERRORS.DATA_LOSS_ACKNOWLEDGEMENT_REQUIRED }, { status: 409 });
  }
  if (!input.expected) {
    return NextResponse.json({ error: 'Abra a prévia de novo antes de excluir.' }, { status: 400 });
  }
  const expected = input.expected;

  const label = (user: (typeof users)[number]) => user.name || user.email || user.username || user.id;
  const batchUserIds = eligible.map((user) => user.id);
  const results: Array<{ id: string; label: string; ok: boolean; error?: string; references?: string[] }> = [];
  const imagesLeft: string[] = [];
  const remaining: string[] = [];

  for (const user of eligible) {
    if (results.length > 0 && Date.now() - startedAt > START_BUDGET_MS) {
      remaining.push(user.id);
      continue;
    }
    try {
      const deletion = await purgeUser({
        userId: user.id,
        actorUserId: session.user.id,
        batchUserIds,
        transferToUserId: input.transferToUserId,
        expected,
        deleteBusinessIds: input.deleteBusinessIds,
        confirmTestPayments: input.confirmTestPayments,
      });
      imagesLeft.push(...deletion.images.leftover);
      // Sem dados pessoais do excluído: só identificadores e totais.
      console.info('Admin user purge completed', {
        actorUserId: session.user.id,
        deletedUserId: user.id,
        totals: JSON.stringify(deletion.totals),
        preservedBusinesses: deletion.preservedBusinesses,
        preservedGroups: deletion.preservedGroups,
        stripeClosed: deletion.stripe.closed,
        imagesDeleted: deletion.images.deleted,
        imagesLeft: deletion.images.leftover.length,
      });
      results.push({ id: user.id, label: label(user), ok: true });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      // Sem o objeto do erro: ele pode carregar dados pessoais de quem estava sendo excluído.
      if (!ERRORS[code]) {
        const reason = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error instanceof Error ? error.name : 'unknown';
        console.error('Bulk user deletion failed', { userId: user.id, reason });
      }
      const references = error instanceof PurgeBlockedError ? error.references : undefined;
      results.push({ id: user.id, label: label(user), ok: false, error: ERRORS[code] ?? 'Não foi possível excluir este usuário.', references });
    }
  }

  logAdminAction({
    actor: { id: session.user.id, role: session.user.role },
    action: 'user.bulk_purge',
    targetType: 'user',
    targetIds: results.filter((item) => item.ok).map((item) => item.id),
    reason: input.reason,
    meta: { requested: ids.length, deleted: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length, remaining: remaining.length },
  });

  return NextResponse.json({
    results,
    remaining,
    imagesLeft,
    deleted: results.filter((item) => item.ok).length,
    failed: results.filter((item) => !item.ok).length,
  });
}
