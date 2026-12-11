import { EventStatus, VisibilityScope } from '@prisma/client';
import { resolveRegionScope, regionWhereFor } from '@/lib/region-scope';
import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { sessionEnded } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { findRegionByKey } from '@/lib/region-store';
import { slugify, uniqueSlug } from '@/lib/slug';
import { eventSchema } from '@/lib/validators';
import { eventsUseCases } from '@/lib/server/events-usecases';
import { permissionBlock } from '@/lib/authz/guard';

export async function GET(request: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return sessionEnded();
  const viewerId = session?.user?.id ?? '';
  const isAdmin = session?.user?.role === 'ADMIN';
  const { searchParams } = new URL(request.url);
  const viewerRegionKey = resolveRegionScope(session, searchParams.get('region')).regionKey;

  const result = await eventsUseCases.listEvents({
    viewerId,
    isAdmin,
    regionKey: viewerRegionKey,
    category: searchParams.get('category') || undefined,
    past: searchParams.get('past') === '1',
  });

  // Mapeia para o formato esperado pelo client (EventItem[])
  const events = result.events.map((event) => ({
    id: event.id,
    slug: event.slug,
    title: event.title,
    venueName: event.venueName,
    category: event.category,
    startsAt: event.startsAt,
    locationLabel: event.locationLabel,
    description: event.description,
    endsAt: event.endsAt ?? null,
    regionKey: event.regionKey,
    externalUrl: event.externalUrl ?? null,
    imageUrl: event.imageUrl ?? null,
    galleryUrls: event.galleryUrls,
    status: event.status,
    isFavorite: event.isFavorite,
    canEdit: event.canEdit,
    isPendingReview: event.isPendingReview,
    publicPath: event.publicPath,
    ratingAverage: event.ratingAverage,
    ratingCount: event.ratingCount,
    interestCount: event.interestCount,
    interestPreview: event.interestPreview,
    canViewInterestedUsers: event.canViewInterestedUsers,
    canUnlockInterestedUsers: event.canUnlockInterestedUsers,
  }));

  return NextResponse.json({ events, scope: result.scope });
}

export async function POST(request: Request) {
  const session = await getServerAuthSession();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }
  const forbidden = await permissionBlock(session.user, 'events.create');
  if (forbidden) return forbidden;

  const rateLimit = await consumeRateLimit({
    scope: 'event:create',
    key: getRateLimitKey(request, session.user.id),
    max: 4,
    windowMs: 60 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Cadastros demais em pouco tempo. Aguarde antes de enviar outro evento.' },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  if (!session.user.onboardingCompleted) {
    return NextResponse.json(
      { error: 'Complete seu perfil antes de criar um evento.' },
      { status: 400 },
    );
  }

  const body = await request.json();
  const parsed = eventSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos. Revise os campos e tente novamente.' },
      { status: 400 },
    );
  }

  const professionalBusiness = parsed.data.businessId
    ? await prisma.business.findFirst({
        where: {
          id: parsed.data.businessId,
          OR: [
            { createdById: session.user.id },
            { members: { some: { userId: session.user.id } } },
          ],
        },
        select: {
          id: true,
          regionKey: true,
          locationLabel: true,
        },
      })
    : null;

  if (parsed.data.businessId && !professionalBusiness) {
    return NextResponse.json(
      { error: 'Selecione um perfil profissional valido para cadastrar o evento.' },
      { status: 403 },
    );
  }

  const effectiveRegionKey = professionalBusiness?.regionKey ?? parsed.data.regionKey;
  const region = professionalBusiness
    ? null
    : await findRegionByKey(effectiveRegionKey, { activeOnly: true });

  if (!professionalBusiness && !region) {
    return NextResponse.json({ error: 'Selecione uma região valida.' }, { status: 400 });
  }

  const baseSlug = slugify(parsed.data.title);
  const slug =
    baseSlug &&
    !(await prisma.event.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    }))
      ? baseSlug
      : uniqueSlug(parsed.data.title);

  const event = await prisma.$transaction(async (tx) => {
    const created = await tx.event.create({
      data: {
        title: parsed.data.title,
        slug,
        description: parsed.data.description,
        venueName: parsed.data.venueName,
        category: parsed.data.category,
        startsAt: new Date(parsed.data.startsAt),
        endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
        locationLabel: professionalBusiness?.locationLabel ?? region!.label,
        regionKey: professionalBusiness?.regionKey ?? region!.key,
        externalUrl: parsed.data.externalUrl,
        imageUrl: parsed.data.imageUrl,
        galleryUrls: parsed.data.galleryUrls,
        visibilityScope: VisibilityScope.USER_REGION,
        status: EventStatus.PENDING_REVIEW,
        createdById: session.user.id,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
      },
    });

    if (professionalBusiness) {
      await tx.$executeRaw`
        UPDATE "public"."Event"
        SET "businessId" = ${professionalBusiness.id}
        WHERE "id" = ${created.id}
      `;
    }

    return created;
  });

  return NextResponse.json({
    event,
    message: 'Event submitted for review',
  });
}

