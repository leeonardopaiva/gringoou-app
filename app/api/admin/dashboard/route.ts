import { BusinessStatus, CommunityPostStatus, EventStatus, SuggestionStatus, UserRole } from '@prisma/client';
import { NextResponse } from 'next/server';
import { ensureRegionCatalog } from '@/lib/region-store';
import { requireAdminSession } from '@/lib/require-admin';
import { effectivePermissions } from '@/lib/authz/guard';
import { prisma } from '@/lib/prisma';
import { getPeriodStats } from '@/lib/dashboard-period-stats';
import { buildGrowthSeries, recentCount } from '@/lib/waitlist-growth';

export async function GET() {
  const { session, response } = await requireAdminSession();

  if (response || !session) {
    return response;
  }

  // Módulo revogado na matriz de permissões também some das listas do painel geral.
  const can = await effectivePermissions({ role: session.user.role, email: session.user.email });

  await ensureRegionCatalog();

  const [
    pendingBusinesses,
    pendingEvents,
    pendingPosts,
    banners,
    businesses,
    events,
    users,
    totalUsers,
    publishedBusinesses,
    publishedEvents,
    publishedPosts,
    businessOwners,
    totalRegions,
    activeRegions,
    regions,
    newSuggestions,
    suggestions,
  ] = await Promise.all([
    prisma.business.findMany({
      where: { status: BusinessStatus.PENDING_REVIEW },
      orderBy: [{ createdAt: 'asc' }],
      take: 12,
      select: {
        id: true,
        name: true,
        category: true,
        address: true,
        locationLabel: true,
        createdAt: true,
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    prisma.event.findMany({
      where: { status: EventStatus.PENDING_REVIEW },
      orderBy: [{ createdAt: 'asc' }],
      take: 12,
      select: {
        id: true,
        title: true,
        venueName: true,
        locationLabel: true,
        startsAt: true,
        createdAt: true,
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    prisma.communityPost.findMany({
      where: { status: CommunityPostStatus.PENDING_REVIEW },
      orderBy: [{ createdAt: 'asc' }],
      take: 12,
      select: {
        id: true,
        content: true,
        locationLabel: true,
        createdAt: true,
        author: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
          },
        },
      },
    }),
    prisma.banner.findMany({
      where: { adAccountId: null },
      orderBy: [{ updatedAt: 'desc' }],
      take: 18,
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
        _count: {
          select: {
            registrations: true,
            impressions: true,
          },
        },
        registrations: {
          orderBy: [{ createdAt: 'desc' }],
          take: 5,
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            locationLabel: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.business.findMany({
      orderBy: [{ updatedAt: 'desc' }],
      take: 18,
      select: {
        id: true,
        name: true,
        slug: true,
        category: true,
        description: true,
        phone: true,
        whatsapp: true,
        website: true,
        instagram: true,
        address: true,
        locationLabel: true,
        regionKey: true,
        visibilityScope: true,
        visibilityRegionKey: true,
        imageUrl: true,
        galleryUrls: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        visibilityRegion: {
          select: {
            key: true,
            label: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    prisma.event.findMany({
      orderBy: [{ updatedAt: 'desc' }],
      take: 18,
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        venueName: true,
        startsAt: true,
        endsAt: true,
        locationLabel: true,
        regionKey: true,
        visibilityScope: true,
        visibilityRegionKey: true,
        externalUrl: true,
        imageUrl: true,
        galleryUrls: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        visibilityRegion: {
          select: {
            key: true,
            label: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    prisma.user.findMany({
      orderBy: [{ updatedAt: 'desc' }],
      take: 24,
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
    }),
    prisma.user.count(),
    prisma.business.count({ where: { status: BusinessStatus.PUBLISHED } }),
    prisma.event.count({ where: { status: EventStatus.PUBLISHED } }),
    prisma.communityPost.count({ where: { status: CommunityPostStatus.PUBLISHED } }),
    prisma.user.count({ where: { role: UserRole.BUSINESS_OWNER } }),
    prisma.region.count(),
    prisma.region.count({ where: { isActive: true } }),
    prisma.region.findMany({
      orderBy: [{ label: 'asc' }],
      select: {
        key: true,
        label: true,
        city: true,
        state: true,
        countryCode: true,
        lat: true,
        lng: true,
        aliases: true,
        isActive: true,
        updatedAt: true,
      },
    }),
    prisma.suggestion.count({ where: { status: SuggestionStatus.NEW } }),
    prisma.suggestion.findMany({
      orderBy: [{ createdAt: 'desc' }],
      take: 24,
      select: {
        id: true,
        category: true,
        message: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            image: true,
            locationLabel: true,
          },
        },
      },
    }),
  ]);

  const [totalReferrals, convertedReferrals, topReferrers] = await Promise.all([
    prisma.user.count({ where: { referredById: { not: null } } }),
    prisma.user.count({ where: { referredById: { not: null }, onboardingCompleted: true } }),
    prisma.user.groupBy({ by: ['referredById'], where: { referredById: { not: null }, onboardingCompleted: true }, _count: { _all: true }, orderBy: { _count: { referredById: 'desc' } }, take: 1 }),
  ]);
  // Lista de interesse da landing: total, situação, países e cadastros por dia (a série acumulada sai daqui).
  const [waitlistDays, waitlistStatus, waitlistCountries] = await Promise.all([
    prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`SELECT date_trunc('day', "createdAt") AS day, count(*)::bigint AS count FROM "WaitlistEntry" GROUP BY 1 ORDER BY 1`,
    prisma.waitlistEntry.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.waitlistEntry.groupBy({ by: ['country'], where: { country: { not: null } }, _count: { _all: true }, orderBy: { _count: { country: 'desc' } }, take: 3 }),
  ]);
  const waitlistRows = waitlistDays.map((row) => ({ day: row.day, count: Number(row.count) }));
  const waitlistCount = (status: string) => waitlistStatus.find((item) => item.status === status)?._count._all ?? 0;
  const periods = await getPeriodStats();
  const topReferrerId = topReferrers[0]?.referredById;
  const topReferrer = topReferrerId ? await prisma.user.findUnique({ where: { id: topReferrerId }, select: { id: true, name: true, username: true, locationLabel: true, regionKey: true, interests: true } }) : null;

  return NextResponse.json({
    stats: {
      totalUsers,
      businessOwners,
      publishedBusinesses,
      publishedEvents,
      publishedPosts,
      pendingBusinesses: pendingBusinesses.length,
      pendingEvents: pendingEvents.length,
      pendingPosts: pendingPosts.length,
      totalRegions,
      activeRegions,
      newSuggestions,
      totalReferrals,
      convertedReferrals,
    },
    pendingBusinesses: can.has('businesses.manage') ? pendingBusinesses : [],
    pendingEvents: can.has('events.manage') ? pendingEvents : [],
    pendingPosts: can.has('community.review') ? pendingPosts : [],
    banners: can.has('banners.manage') ? banners : [],
    businesses: can.has('businesses.manage') ? businesses : [],
    events: can.has('events.manage') ? events : [],
    users: can.has('users.manage') ? users : [],
    regions,
    suggestions,
    periods,
    waitlist: {
      total: waitlistRows.reduce((sum, row) => sum + row.count, 0),
      last7Days: recentCount(waitlistRows, 7),
      last30Days: recentCount(waitlistRows, 30),
      byStatus: { pending: waitlistCount('PENDING'), invited: waitlistCount('INVITED'), active: waitlistCount('ACTIVE') },
      topCountries: waitlistCountries.map((item) => ({ country: item.country as string, count: item._count._all })),
      series: buildGrowthSeries(waitlistRows),
    },
    referrals: { total: totalReferrals, converted: convertedReferrals, conversionRate: totalReferrals ? Math.round((convertedReferrals / totalReferrals) * 100) : 0, topReferrer: topReferrer ? { ...topReferrer, count: topReferrers[0]._count._all } : null },
  });
}
