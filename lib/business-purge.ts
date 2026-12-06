import 'server-only';

import { AdPaymentStatus, Prisma, UserRole } from '@prisma/client';
import { PurgeBlockedError, closeOpenPayments } from '@/lib/ads/checkout-closing';
import { purgeCloudinaryImages } from '@/lib/cloudinary-purge';
import { prisma } from '@/lib/prisma';
import { recordPayments } from '@/lib/payment-ledger';
import { describePaidPayments, stripeOrNull } from '@/lib/user-purge';

/**
 * Exclusão de UM negócio pelo admin, sem excluir o usuário (para limpar negócios de teste).
 *
 * Apaga o negócio e tudo o que está ligado a ele: eventos e vagas do negócio (com avaliações, favoritos e
 * comentários), posts publicados como o negócio, conversas do marketplace do negócio (com as mensagens) e a
 * conta Ads do negócio (com campanhas, cobranças, impressões e pagamentos). O usuário responsável continua ativo.
 *
 * Pagamentos: antes de apagar, cada pagamento confirmado é gravado no registro financeiro permanente
 * (PaymentRecord), que não depende do negócio. Pagamento confirmado exige a confirmação do admin; checkouts em
 * aberto são encerrados no provedor antes (se algum já foi pago ou não puder ser encerrado, nada é apagado).
 * As imagens saem do Cloudinary.
 *
 * Prévia e execução usam a mesma coleta; a execução recusa apagar algo que a prévia não listou.
 */

type Db = Prisma.TransactionClient;
type Where = Record<string, unknown>;

export const BUSINESS_MANIFEST_KEYS = ['business', 'event', 'job', 'communityPost', 'marketplaceConversation', 'adAccount', 'banner'] as const;
export type BusinessManifest = Record<(typeof BUSINESS_MANIFEST_KEYS)[number], string[]>;

/** Ordem de exclusão (filhos antes dos pais), com o filtro de cada tabela. */
const ORDER = [
  'analyticsEvent', 'adImpression', 'adCharge', 'bannerRegistration', 'adPayment', 'adCouponRedemption', 'adNotification',
  'banner', 'adAccountUser', 'adAccount',
  'conversationState', 'marketplaceMessage', 'marketplaceConversation',
  'communityPostPreference', 'postReaction', 'postReport', 'postComment', 'communityPost',
  'jobComment', 'job',
  'eventFavorite', 'eventRating', 'event',
  'businessFavorite', 'businessRating', 'businessMember', 'businessSlugRedirect', 'business',
] as const;
type Model = (typeof ORDER)[number];

type Delegate = { count: (args: { where: Where }) => Promise<number>; deleteMany: (args: { where: Where }) => Promise<{ count: number }> };
const delegate = (db: Db, model: string) => (db as unknown as Record<string, Delegate>)[model];

const personLabel = (person: { name: string | null; username: string | null; email: string | null }) =>
  person.name || person.username || person.email || 'Usuário';

async function collectBusinessPurge(db: Db, businessId: string) {
  const business = await db.business.findUnique({
    where: { id: businessId },
    select: {
      id: true, name: true, slug: true, imageUrl: true, galleryUrls: true,
      createdBy: { select: { name: true, username: true, email: true } },
    },
  });
  if (!business) return null;

  const [events, jobs, posts, conversations, adAccount] = await Promise.all([
    db.event.findMany({ where: { businessId }, select: { id: true, imageUrl: true, galleryUrls: true } }),
    db.job.findMany({ where: { businessId }, select: { id: true, imageUrl: true, galleryUrls: true } }),
    db.communityPost.findMany({ where: { businessAuthorId: businessId }, select: { id: true, imageUrl: true } }),
    db.marketplaceConversation.findMany({ where: { businessId }, select: { id: true } }),
    db.adAccount.findUnique({ where: { businessId }, select: { id: true, name: true, logoUrl: true, _count: { select: { users: true } } } }),
  ]);
  const banners = adAccount ? await db.banner.findMany({ where: { adAccountId: adAccount.id }, select: { id: true, imageUrl: true } }) : [];

  const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id).sort();
  const eventIds = ids(events);
  const jobIds = ids(jobs);
  const postIds = ids(posts);
  const conversationIds = ids(conversations);
  const bannerIds = ids(banners);
  const adAccountIds = adAccount ? [adAccount.id] : [];
  const inList = (field: string, list: string[]): Where => ({ [field]: { in: list } });

  const wheres: Record<Model, Where> = {
    analyticsEvent: { targetType: 'banner', targetKey: { in: bannerIds } },
    adImpression: inList('bannerId', bannerIds),
    adCharge: inList('bannerId', bannerIds),
    bannerRegistration: inList('bannerId', bannerIds),
    adPayment: inList('bannerId', bannerIds),
    adCouponRedemption: { OR: [inList('bannerId', bannerIds), inList('adAccountId', adAccountIds)] },
    adNotification: { OR: [inList('adAccountId', adAccountIds), inList('href', conversationIds.map((id) => `/ads/inbox?conversation=${id}`))] },
    banner: inList('id', bannerIds),
    adAccountUser: inList('adAccountId', adAccountIds),
    adAccount: inList('id', adAccountIds),
    conversationState: inList('conversationId', conversationIds),
    marketplaceMessage: inList('conversationId', conversationIds),
    marketplaceConversation: inList('id', conversationIds),
    communityPostPreference: inList('postId', postIds),
    postReaction: inList('postId', postIds),
    postReport: inList('postId', postIds),
    postComment: inList('postId', postIds),
    communityPost: inList('id', postIds),
    jobComment: inList('jobId', jobIds),
    job: inList('id', jobIds),
    eventFavorite: inList('eventId', eventIds),
    eventRating: inList('eventId', eventIds),
    event: inList('id', eventIds),
    businessFavorite: inList('businessId', [businessId]),
    businessRating: inList('businessId', [businessId]),
    businessMember: inList('businessId', [businessId]),
    businessSlugRedirect: inList('businessId', [businessId]),
    business: inList('id', [businessId]),
  };

  const totals: Partial<Record<Model, number>> = {};
  for (const model of ORDER) {
    const count = await delegate(db, model).count({ where: wheres[model] });
    if (count) totals[model] = count;
  }

  const payments = await db.adPayment.findMany({
    where: { bannerId: { in: bannerIds } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true,
      status: true, paidAt: true, createdAt: true, banner: { select: { name: true, headline: true } },
    },
  });

  const imageUrls = [
    business.imageUrl, ...business.galleryUrls,
    ...events.flatMap((item) => [item.imageUrl, ...item.galleryUrls]),
    ...jobs.flatMap((item) => [item.imageUrl, ...item.galleryUrls]),
    ...posts.map((item) => item.imageUrl),
    ...banners.map((item) => item.imageUrl),
    adAccount?.logoUrl,
  ].filter((url): url is string => Boolean(url));

  const manifest: BusinessManifest = {
    business: [business.id], event: eventIds, job: jobIds, communityPost: postIds,
    marketplaceConversation: conversationIds, adAccount: adAccountIds, banner: bannerIds,
  };
  return {
    business: { id: business.id, name: business.name, slug: business.slug, owner: personLabel(business.createdBy) },
    adAccount: adAccount ? { id: adAccount.id, name: adAccount.name, members: adAccount._count.users } : null,
    totals,
    wheres,
    imageUrls: Array.from(new Set(imageUrls)),
    manifest,
    paidPayments: payments.filter((payment) => payment.status === AdPaymentStatus.PAID || payment.status === AdPaymentStatus.REFUNDED),
    openPayments: payments.filter((payment) => payment.provider === 'STRIPE' && (payment.status === AdPaymentStatus.PENDING || payment.status === AdPaymentStatus.FAILED)),
  };
}

/** O que a execução apagaria e a prévia não listou. Vazio quando tudo bate. */
export function unexpectedInBusinessManifest(actual: BusinessManifest, expected: Partial<Record<string, string[]>>) {
  const extra: string[] = [];
  for (const key of BUSINESS_MANIFEST_KEYS) {
    const allowed = new Set(expected[key] ?? []);
    const count = actual[key].filter((id) => !allowed.has(id)).length;
    if (count) extra.push(`${key}: ${count}`);
  }
  return extra;
}

export async function previewBusinessPurge(businessId: string) {
  const plan = await collectBusinessPurge(prisma, businessId);
  if (!plan) return null;
  return {
    business: plan.business,
    adAccount: plan.adAccount,
    totals: plan.totals,
    imageCount: plan.imageUrls.length,
    manifest: plan.manifest,
    paidPayments: await describePaidPayments(plan.paidPayments),
    openCheckouts: plan.openPayments.length,
  };
}

export type BusinessPurgePreview = NonNullable<Awaited<ReturnType<typeof previewBusinessPurge>>>;

const isWriteConflict = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
const isTimeout = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2028' || error.code === 'P2024');
const TRANSACTION = { maxWait: 10_000, timeout: 30_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
const MAX_ATTEMPTS = 4;

export type BusinessPurgeOptions = {
  businessId: string;
  actorUserId: string;
  /** O que a prévia listou. */
  expected: Partial<Record<string, string[]>>;
  /** O admin marcou "são pagamentos de teste, pode apagar". */
  confirmTestPayments?: boolean;
};

async function loadAllowedPlan(tx: Db, { businessId, actorUserId, expected }: BusinessPurgeOptions) {
  const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { role: true } });
  if (actor?.role !== UserRole.ADMIN) throw new Error('ACTOR_NOT_ADMIN');
  const plan = await collectBusinessPurge(tx, businessId);
  if (!plan) throw new Error('BUSINESS_NOT_FOUND');
  // Algo novo ficou ligado ao negócio depois da prévia: não apaga o que o admin não viu.
  const extra = unexpectedInBusinessManifest(plan.manifest, expected);
  if (extra.length) throw new PurgeBlockedError('PLAN_CHANGED', extra);
  return plan;
}

/** Apaga o negócio e o que está ligado a ele. Tudo ou nada; o usuário responsável continua ativo. */
export async function purgeBusiness(options: BusinessPurgeOptions) {
  try {
    // A conferência com a prévia vem antes de qualquer efeito no provedor de pagamentos.
    const preflight = await prisma.$transaction((tx) => loadAllowedPlan(tx, options), TRANSACTION);
    const paid = await describePaidPayments(preflight.paidPayments);
    const modes = new Map(paid.map((payment) => [payment.id, payment.mode] as const));
    if (paid.length && !options.confirmTestPayments) throw new Error('PAID_PAYMENTS_ACK_REQUIRED');
    const closed = await closeOpenPayments(preflight.openPayments, stripeOrNull());
    const checkedPaid = new Set(paid.map((payment) => payment.id));
    const closedOpen = new Set(preflight.openPayments.map((payment) => payment.id));

    for (let attempt = 1; ; attempt += 1) {
      try {
        const outcome = await prisma.$transaction(async (tx) => {
          const plan = await loadAllowedPlan(tx, options);
          // Pagamento que surgiu ou mudou depois da conferência não foi verificado: não apaga nada.
          if (plan.paidPayments.some((payment) => !checkedPaid.has(payment.id)) || plan.openPayments.some((payment) => !closedOpen.has(payment.id))) {
            throw new PurgeBlockedError('PAYMENTS_CHANGED');
          }
          // Registro financeiro permanente antes de apagar os pagamentos.
          await recordPayments(tx, plan.paidPayments.map((payment) => payment.id), modes);
          const totals: Partial<Record<Model, number>> = {};
          for (const model of ORDER) {
            const { count } = await delegate(tx, model).deleteMany({ where: plan.wheres[model] });
            if (count) totals[model] = count;
          }
          return { totals, imageUrls: plan.imageUrls };
        }, TRANSACTION);

        return { totals: outcome.totals, stripe: { closed }, images: await purgeCloudinaryImages(outcome.imageUrls) };
      } catch (error) {
        if (!isWriteConflict(error) || attempt >= MAX_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
  } catch (error) {
    if (isTimeout(error)) throw new Error('TRANSACTION_TIMEOUT');
    throw error;
  }
}

export const BUSINESS_PURGE_ERRORS: Record<string, { message: string; status: number }> = {
  BUSINESS_NOT_FOUND: { message: 'Negócio não encontrado.', status: 404 },
};
