import { logAdminAction } from '@/lib/admin-audit';
import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { findRegionByKey } from '@/lib/region-store';
import { protectedAccountViolation } from '@/lib/protected-accounts';
import { requireAdminSession } from '@/lib/require-admin';
import { validateUsernameValue } from '@/lib/username';
import { adminUserSchema } from '@/lib/validators';
import { getUserDeletionImpact } from '@/lib/user-deletion';
import { purgeManifestSchema, purgeErrorResponse } from '@/lib/admin-purge-request';
import { PURGE_ERRORS, previewUserPurge, purgeUser } from '@/lib/user-purge';

export const runtime = 'nodejs';
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{
    userId: string;
  }>;
};

const deleteUserSchema = z.object({
  confirmation: z.string().trim().min(1),
  /** Quem recebe negócios, grupos, eventos, vagas, moradias e contas Ads do usuário (opcional). */
  transferToUserId: z.string().cuid().optional(),
  deleteOwnedContent: z.boolean().default(false),
  /** Negócios com outro dono que também devem ser apagados. */
  deleteBusinessIds: z.array(z.string().cuid()).max(200).default([]),
  confirmTestPayments: z.boolean().default(false),
  /** Lista do que a prévia mostrou. A exclusão recusa apagar algo que não esteja nela. */
  expected: purgeManifestSchema,
});

export async function GET(request: Request, context: RouteContext) {
  const { response } = await requireAdminSession('users.delete');
  if (response) return response;
  const { userId } = await context.params;
  const params = new URL(request.url).searchParams;
  const deleteBusinessIds = params.getAll('deleteBusiness').slice(0, 200);
  const transferTo = params.get('transferTo') || undefined;
  try {
    const [impact, preview, transferCandidates] = await Promise.all([
      getUserDeletionImpact(userId),
      previewUserPurge([userId], deleteBusinessIds, transferTo),
      prisma.user.findMany({
        where: { id: { not: userId } },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        take: 200,
        select: { id: true, name: true, username: true, email: true },
      }),
    ]);
    return impact
      ? NextResponse.json({ impact, preview, transferCandidates })
      : NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  } catch (error) {
    const mapped = purgeErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const { session, response } = await requireAdminSession('users.manage');

  if (response) {
    return response;
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }

  const body = await request.json();
  const parsed = adminUserSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos do usuário.' },
      { status: 400 },
    );
  }

  const { userId } = await context.params;
  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      email: true,
    },
  });

  if (!targetUser) {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  }

  if (userId === session.user.id && parsed.data.role !== 'ADMIN') {
    return NextResponse.json(
      { error: 'Você não pode remover sua própria permissão de administrador.' },
      { status: 400 },
    );
  }

  if (targetUser.role === 'ADMIN' && parsed.data.role !== 'ADMIN') {
    const adminCount = await prisma.user.count({
      where: {
        role: 'ADMIN',
      },
    });

    if (adminCount <= 1) {
      return NextResponse.json(
        { error: 'Não é permitido rebaixar o último administrador da plataforma.' },
        { status: 400 },
      );
    }
  }

  const violation = protectedAccountViolation({
    actorEmail: session.user.email,
    target: targetUser,
    next: { email: parsed.data.email, role: parsed.data.role },
  });
  if (violation) {
    logAdminAction({ actor: { id: session.user.id, role: session.user.role }, action: 'access.denied', targetType: 'user', targetIds: [userId], result: 'denied' });
    return NextResponse.json({ error: violation, code: 'PROTECTED_ACCOUNT' }, { status: 403 });
  }

  const region = await findRegionByKey(parsed.data.regionKey);

  if (!region) {
    return NextResponse.json({ error: 'Região inválida.' }, { status: 400 });
  }

  const usernameValidation = validateUsernameValue(parsed.data.username);

  if (usernameValidation.error) {
    return NextResponse.json({ error: usernameValidation.error }, { status: 400 });
  }

  const existingUser = await prisma.user.findFirst({
    where: {
      username: usernameValidation.normalized,
      NOT: {
        id: userId,
      },
    },
    select: {
      id: true,
    },
  });

  if (existingUser) {
    return NextResponse.json({ error: 'Esse nome público já está em uso.' }, { status: 409 });
  }

  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        name: parsed.data.name,
        username: usernameValidation.normalized,
        email: parsed.data.email,
        phone: parsed.data.phone,
        image: parsed.data.image ?? null,
        role: parsed.data.role,
        locationLabel: region.label,
        regionKey: region.key,
        onboardingCompleted: parsed.data.onboardingCompleted,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        role: true,
        locationLabel: true,
        regionKey: true,
        onboardingCompleted: true,
        image: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (targetUser.role !== user.role) {
      logAdminAction({
        actor: { id: session.user.id, role: session.user.role },
        action: 'user.role_change',
        targetType: 'user',
        targetIds: [userId],
        meta: { from: targetUser.role, to: user.role },
      });
    }
    return NextResponse.json({ user });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { error: 'Email ou nome público já está em uso.' },
        { status: 409 },
      );
    }

    throw error;
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const { session, response } = await requireAdminSession('users.delete');

  if (response) {
    return response;
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }

  const { userId } = await context.params;

  if (userId === session.user.id) {
    return NextResponse.json(
      { error: 'Você não pode excluir a própria conta de administrador.' },
      { status: 400 },
    );
  }

  const parsed = deleteUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Revise a confirmação e as opções de exclusão.' }, { status: 400 });
  }

  const impact = await getUserDeletionImpact(userId);
  if (!impact) return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  if (impact.user.role === 'ADMIN') {
    return NextResponse.json({ error: PURGE_ERRORS.ADMIN_PROTECTED.message }, { status: PURGE_ERRORS.ADMIN_PROTECTED.status });
  }
  if (parsed.data.confirmation !== impact.confirmationValue) {
    return NextResponse.json({ error: 'A confirmação digitada não corresponde ao usuário.' }, { status: 400 });
  }

  try {
    if (!parsed.data.deleteOwnedContent) {
      return NextResponse.json({ error: 'Confirme que os conteúdos vinculados podem ser excluídos.' }, { status: 409 });
    }
    const deletion = await purgeUser({
      userId,
      actorUserId: session.user.id,
      deleteBusinessIds: parsed.data.deleteBusinessIds,
      transferToUserId: parsed.data.transferToUserId,
      expected: parsed.data.expected,
      confirmTestPayments: parsed.data.confirmTestPayments,
    });
    // Sem dados pessoais do excluído: só identificadores e totais.
    console.info('Admin user purge completed', {
      actorUserId: session.user.id,
      deletedUserId: userId,
      transferToUserId: parsed.data.transferToUserId ?? null,
      totals: JSON.stringify(deletion.totals),
      preservedBusinesses: deletion.preservedBusinesses,
      preservedGroups: deletion.preservedGroups,
      stripeClosed: deletion.stripe.closed,
      imagesDeleted: deletion.images.deleted,
      imagesLeft: deletion.images.leftover.length,
    });
    logAdminAction({
      actor: { id: session.user.id, role: session.user.role },
      action: 'user.purge',
      targetType: 'user',
      targetIds: [userId],
      meta: { transferred: Boolean(parsed.data.transferToUserId) },
    });
    return NextResponse.json({ success: true, deletion });
  } catch (error) {
    const mapped = purgeErrorResponse(error);
    if (mapped) return mapped;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
    }

    throw error;
  }
}
