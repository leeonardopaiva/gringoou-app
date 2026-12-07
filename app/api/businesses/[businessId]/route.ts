import { BusinessStatus } from '@prisma/client';
import { z } from 'zod';
import { isValidPhone } from '@/lib/forms/phone';
import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { sessionEnded } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { isVisibleForRegion } from '@/lib/visibility';
import { validateBusinessSlug } from '@/lib/business-slug';
import { optionalUrl, optionalUrlArray } from '@/lib/validators';
import { getMockBusinessDetail, USE_MOCKS } from '@/lib/server/mocks';

type RouteContext = {
  params: Promise<{
    businessId: string;
  }>;
};

const urlFieldsSchema = z.object({
  website: optionalUrl,
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray.optional(),
});

export async function GET(_request: Request, context: RouteContext) {
  const { businessId } = await context.params;

  if (USE_MOCKS) {
    return NextResponse.json(getMockBusinessDetail(businessId));
  }

  const session = await getServerAuthSession();
  if (!session?.user?.id) return sessionEnded();

  const redirected = await prisma.businessSlugRedirect.findUnique({ where: { slug: businessId }, select: { businessId: true } });
  const resolvedBusinessId = redirected?.businessId || businessId;

  const business = await prisma.business.findFirst({
    where: {
      OR: [{ id: resolvedBusinessId }, { slug: resolvedBusinessId }],
    },
    select: {
      id: true,
      slug: true,
      name: true,
      category: true,
      description: true,
      address: true,
      imageUrl: true,
      galleryUrls: true,
      locationLabel: true,
      regionKey: true,
      phone: true,
      whatsapp: true,
      website: true,
      instagram: true,
      ratingAverage: true,
      ratingCount: true,
      visibilityScope: true,
      visibilityRegionKey: true,
      status: true,
      ownershipVerifiedAt: true,
      createdById: true,
      createdAt: true,
      createdBy: {
        select: {
          name: true,
        },
      },
      favorites: {
        where: { userId: session?.user?.id || '__no-user__' },
        select: { id: true },
        take: 1,
      },
      ratings: {
        where: { userId: session?.user?.id || '__no-user__' },
        select: { stars: true },
        take: 1,
      },
      members: {
        where: { userId: session?.user?.id || '__no-user__' },
        select: {
          role: true,
          userId: true,
        },
      },
    },
  });

  if (!business) {
    return NextResponse.json({ error: 'Negócio não encontrado.' }, { status: 404 });
  }

  const isViewerMember = Boolean(
    session?.user?.id && business.members.some((member) => member.userId === session.user.id),
  );
  const canView =
    (business.status === BusinessStatus.PUBLISHED &&
      isVisibleForRegion(
        {
          regionKey: business.regionKey,
          visibilityScope: business.visibilityScope,
          visibilityRegionKey: business.visibilityRegionKey,
        },
        session?.user?.regionKey,
      )) ||
    session?.user?.role === 'ADMIN' ||
    session?.user?.id === business.createdById ||
    isViewerMember;

  const canEdit =
    session?.user?.role === 'ADMIN' ||
    session?.user?.id === business.createdById ||
    isViewerMember;

  const canRate =
    Boolean(session?.user?.id) && session?.user?.role !== 'ADMIN' && business.members.length === 0;

  if (!canView) {
    return NextResponse.json({ error: 'Este negócio não está disponível.' }, { status: 404 });
  }

  return NextResponse.json({
    business: {
      ...business,
      members: undefined,
      favorites: undefined,
      ratings: undefined,
      canEdit,
      // Dono do negócio (administrador NÃO é dono): é quem não conversa consigo mesmo.
      isOwner: Boolean(session?.user?.id) && session?.user?.id === business.createdById,
      canRate,
      isFavorite: business.favorites.length > 0,
      viewerRating: business.ratings[0]?.stars ?? null,
      publicPath: `/businesses/${business.slug}`,
    },
  });
}

export async function PUT(request: Request, context: RouteContext) {
  const session = await getServerAuthSession();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  }
  // Endereços (site, imagem, galeria): só http(s), com os mesmos validadores do cadastro (POST).
  // Campo ausente não muda nada; texto vazio limpa o campo.
  const urlFields = urlFieldsSchema.safeParse({ website: body.website ?? undefined, imageUrl: body.imageUrl ?? undefined, galleryUrls: body.galleryUrls ?? undefined });
  if (!urlFields.success) {
    return NextResponse.json({ error: urlFields.error.issues[0]?.message ?? 'Endereço inválido.' }, { status: 400 });
  }
  const { businessId } = await context.params;

  const existingBusiness = await prisma.business.findFirst({
    where: {
      OR: [{ id: businessId }, { slug: businessId }],
    },
    select: {
      id: true,
      slug: true,
      createdById: true,
      members: {
        where: { userId: session.user.id },
        select: {
          role: true,
        },
      },
    },
  });

  if (!existingBusiness) {
    return NextResponse.json({ error: 'Negócio não encontrado.' }, { status: 404 });
  }

  const canEdit =
    session.user.role === 'ADMIN' ||
    session.user.id === existingBusiness.createdById ||
    existingBusiness.members.length > 0;

  if (!canEdit) {
    return NextResponse.json({ error: 'Você não tem permissão para fazer isso.' }, { status: 403 });
  }

  for (const field of ['phone', 'whatsapp'] as const) {
    const value = body[field];
    if (typeof value === 'string' && value.trim() && !isValidPhone(value)) {
      return NextResponse.json({ error: 'Informe um telefone válido, com DDD ou código do país.' }, { status: 400 });
    }
  }

  let nextSlug: string | undefined;
  if (typeof body.slug === 'string' && body.slug.trim() && body.slug.trim() !== existingBusiness.slug) {
    const validation = validateBusinessSlug(body.slug);
    if (validation.error) return NextResponse.json({ error: validation.error }, { status: 400 });
    nextSlug = validation.slug;
    const [usedBusiness, usedRedirect] = await Promise.all([
      prisma.business.findUnique({ where: { slug: nextSlug }, select: { id: true } }),
      prisma.businessSlugRedirect.findUnique({ where: { slug: nextSlug }, select: { slug: true } }),
    ]);
    if (usedBusiness || usedRedirect) return NextResponse.json({ error: 'Esta URL já está em uso.' }, { status: 409 });
  }

  const normalizedImageUrl = typeof body.imageUrl === 'string' ? urlFields.data.imageUrl ?? null : undefined;
  const business = await prisma.$transaction(async (tx) => {
    const updatedBusiness = await tx.business.update({
      where: { id: existingBusiness.id },
      data: {
        slug: nextSlug,
        name: typeof body.name === 'string' ? body.name.trim() : undefined,
        category: typeof body.category === 'string' ? body.category.trim() : undefined,
        description:
          typeof body.description === 'string' ? body.description.trim() || null : undefined,
        address: typeof body.address === 'string' ? body.address.trim() : undefined,
        phone: typeof body.phone === 'string' ? body.phone.trim() || null : undefined,
        whatsapp: typeof body.whatsapp === 'string' ? body.whatsapp.trim() || null : undefined,
        website: typeof body.website === 'string' ? urlFields.data.website ?? null : undefined,
        instagram: typeof body.instagram === 'string' ? body.instagram.trim() || null : undefined,
        imageUrl: normalizedImageUrl,
        // Galeria ausente não muda (o validador devolve lista vazia por padrão, o que apagaria as fotos).
        galleryUrls: body.galleryUrls === undefined || body.galleryUrls === null ? undefined : urlFields.data.galleryUrls,
      },
      select: {
        id: true,
        slug: true,
        name: true,
        category: true,
        description: true,
        address: true,
        phone: true,
        whatsapp: true,
        website: true,
        instagram: true,
        imageUrl: true,
        galleryUrls: true,
        updatedAt: true,
      },
    });

    if (normalizedImageUrl !== undefined) {
      await tx.adAccount.updateMany({
        where: { businessId: existingBusiness.id },
        data: { logoUrl: normalizedImageUrl },
      });
    }

    if (nextSlug) {
      await tx.businessSlugRedirect.upsert({
        where: { slug: existingBusiness.slug },
        create: { slug: existingBusiness.slug, businessId: existingBusiness.id },
        update: { businessId: existingBusiness.id },
      });
    }

    return updatedBusiness;
  });

  return NextResponse.json({ business });
}
