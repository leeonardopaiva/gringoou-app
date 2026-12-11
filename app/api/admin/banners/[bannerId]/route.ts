import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { findRegionByKey } from '@/lib/region-store';
import { requireAdminSession } from '@/lib/require-admin';
import { adminBannerSchema } from '@/lib/validators';

type RouteContext = {
  params: Promise<{
    bannerId: string;
  }>;
};

export async function PUT(request: Request, context: RouteContext) {
  const { session, response } = await requireAdminSession('banners.manage');

  if (response || !session) {
    return response;
  }

  const body = await request.json();
  const parsed = adminBannerSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos do banner.' },
      { status: 400 },
    );
  }

  if (parsed.data.regionKey) {
    const region = await findRegionByKey(parsed.data.regionKey);

    if (!region) {
      return NextResponse.json({ error: 'Região inválida.' }, { status: 400 });
    }
  }

  const { bannerId } = await context.params;

  const paidCampaign = await prisma.banner.findUnique({
    where: { id: bannerId },
    select: { adAccountId: true },
  });
  if (paidCampaign?.adAccountId) {
    return NextResponse.json(
      { error: 'Campanhas comerciais devem ser revisadas exclusivamente na fila de Ads.' },
      { status: 409 },
    );
  }

  try {
    const banner = await prisma.banner.update({
      where: { id: bannerId },
      data: {
        name: parsed.data.name,
        imageUrl: parsed.data.imageUrl,
        type: parsed.data.type,
        placement: 'HOME',
        targetUrl: parsed.data.type === 'LINK' ? parsed.data.targetUrl : null,
        regionKey: parsed.data.regionKey ?? null,
        isActive: parsed.data.isActive,
        campaignStatus: parsed.data.isActive ? 'ACTIVE' : 'PAUSED',
        objective: parsed.data.type === 'REGISTRATION' ? 'LEAD' : 'TRAFFIC',
        billingMode: 'FLAT',
        paymentStatus: 'PAID',
        targetInterests: [],
        targetKeywords: [],
        targetCategories: [],
        startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : null,
        endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
        dailyBudgetCents: null,
        totalBudgetCents: null,
        bidCents: 0,
        checkoutUrl: null,
        paymentProvider: null,
        moderationStatus: 'APPROVED',
        approvedById: session.user.id,
        approvedAt: new Date(),
      },
      select: {
        id: true,
        name: true,
        imageUrl: true,
        type: true,
        placement: true,
        targetUrl: true,
        regionKey: true,
        isActive: true,
        campaignStatus: true,
        objective: true,
        billingMode: true,
        paymentStatus: true,
        targetInterests: true,
        targetKeywords: true,
        targetCategories: true,
        startsAt: true,
        endsAt: true,
        dailyBudgetCents: true,
        totalBudgetCents: true,
        bidCents: true,
        spentCents: true,
        checkoutUrl: true,
        paymentProvider: true,
        createdAt: true,
        updatedAt: true,
        region: {
          select: {
            key: true,
            label: true,
          },
        },
      },
    });

    return NextResponse.json({ banner });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      return NextResponse.json({ error: 'Banner não encontrado.' }, { status: 404 });
    }

    throw error;
  }
}
