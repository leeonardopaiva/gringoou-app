import { CommunityGroupMemberRole, CommunityGroupMembershipStatus, Prisma } from '@prisma/client';
import { resolveRegionScope, regionWhereFor } from '@/lib/region-scope';
import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { sessionEnded } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { findRegionByKey } from '@/lib/region-store';
import { uniqueSlug } from '@/lib/slug';
import { communityGroupSchema } from '@/lib/validators';
import { getMockGroupsPage, USE_MOCKS } from '@/lib/server/mocks';
import { permissionBlock } from '@/lib/authz/guard';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawLimit = Number(searchParams.get('limit') ?? 24);
  const rawOffset = Number(searchParams.get('offset') ?? 0);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 24) : 24;
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;

  if (USE_MOCKS) {
    return NextResponse.json(getMockGroupsPage(limit, offset));
  }

  const session = await getServerAuthSession();
  if (!session?.user?.id) return sessionEnded();
  const search = searchParams.get('search')?.trim();
  const requestedRegion = searchParams.get('region')?.trim();
  const regionScope = resolveRegionScope(session, requestedRegion);
  const region = regionScope.enforced ? (regionScope.regionKey ?? '__sem_regiao__') : requestedRegion;
  const country = searchParams.get('country')?.trim().toUpperCase();
  const mine = searchParams.get('mine') === '1';

  const baseWhere: Prisma.CommunityGroupWhereInput = {
    AND: [
      {
        OR: [
          { isPublic: true },
          ...(session?.user?.id
            ? [{ members: { some: { userId: session.user.id, status: { in: [CommunityGroupMembershipStatus.APPROVED, CommunityGroupMembershipStatus.PENDING] } } } }]
            : []),
        ],
      },
      ...(search
        ? [{
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { category: { contains: search, mode: 'insensitive' as const } },
              { description: { contains: search, mode: 'insensitive' as const } },
            ],
          }]
        : []),
      ...(mine && session?.user?.id ? [{ members: { some: { userId: session.user.id, status: CommunityGroupMembershipStatus.APPROVED } } }] : []),
    ],
  };

  const groupSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    imageUrl: true,
    coverImageUrl: true,
    category: true,
    countryCode: true,
    isPublic: true,
    regionKey: true,
    createdAt: true,
    region: {
      select: {
        label: true,
      },
    },
    _count: {
      select: {
        members: { where: { status: CommunityGroupMembershipStatus.APPROVED } },
      },
    },
    members: {
      where: { status: CommunityGroupMembershipStatus.APPROVED },
      orderBy: {
        createdAt: 'desc' as const,
      },
      take: 4,
      select: {
        id: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            image: true,
            locationLabel: true,
          },
        },
      },
    },
  } as const;

  const groups = await prisma.communityGroup.findMany({
    where: {
      ...baseWhere,
      ...(region
        ? {
            regionKey: region,
          }
        : {}),
      ...(country ? { countryCode: country } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    take: limit + 1,
    skip: offset,
    select: groupSelect,
  });

  const hasMore = groups.length > limit;
  const pageGroups = hasMore ? groups.slice(0, limit) : groups;

  return NextResponse.json({
    groups: pageGroups.map((group) => ({
      id: group.id,
      name: group.name,
      slug: group.slug,
      description: group.description,
      imageUrl: group.imageUrl,
      coverImageUrl: group.coverImageUrl,
      category: group.category,
      countryCode: group.countryCode,
      isPublic: group.isPublic,
      regionKey: group.regionKey,
      regionLabel: group.region?.label ?? null,
      memberCount: group._count.members,
      createdAt: group.createdAt,
      memberPreviews: group.members.map((membership) => ({
        id: membership.user.id,
        name: membership.user.name,
        username: membership.user.username,
        image: membership.user.image,
        locationLabel: membership.user.locationLabel,
      })),
      publicPath: `/groups/${group.slug}`,
    })),
    hasMore,
    nextOffset: offset + pageGroups.length,
  });
}

export async function POST(request: Request) {
  const session = await getServerAuthSession();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }
  const forbidden = await permissionBlock(session.user, 'groups.create');
  if (forbidden) return forbidden;

  if (!session.user.onboardingCompleted) {
    return NextResponse.json({ error: 'Complete seu perfil antes de criar um grupo.' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = communityGroupSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos do grupo.' },
      { status: 400 },
    );
  }

  const region = parsed.data.regionKey
    ? await findRegionByKey(parsed.data.regionKey, { activeOnly: true })
    : null;

  if (parsed.data.regionKey && !region) {
    return NextResponse.json({ error: 'Selecione uma região valida.' }, { status: 400 });
  }

  // Mantém a URL legível, mas inclui um código estável para impedir colisões
  // mesmo quando grupos com o mesmo nome são criados simultaneamente.
  const slug = uniqueSlug(parsed.data.name);

  const group = await prisma.communityGroup.create({
    data: {
      name: parsed.data.name,
      slug,
      description: parsed.data.description,
      imageUrl: parsed.data.imageUrl,
      coverImageUrl: parsed.data.coverImageUrl,
      category: parsed.data.category,
      regionKey: region?.key,
      countryCode: region?.countryCode ?? parsed.data.countryCode,
      isPublic: parsed.data.isPublic,
      createdById: session.user.id,
      members: {
        create: {
          userId: session.user.id,
          role: CommunityGroupMemberRole.OWNER,
          status: CommunityGroupMembershipStatus.APPROVED,
        },
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
  });

  return NextResponse.json({
    group: {
      ...group,
      publicPath: `/groups/${group.slug}`,
    },
    message: 'Grupo criado.',
  });
}
