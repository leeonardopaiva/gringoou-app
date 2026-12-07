import 'server-only';

import { AdPaymentStatus, Prisma, UserRole } from '@prisma/client';
import { PurgeBlockedError, closeOpenPayments } from '@/lib/ads/checkout-closing';
import { BUSINESS_PURGE_ERRORS, previewBusinessPurge, purgeBusiness } from '@/lib/business-purge';
import { purgeCloudinaryImages } from '@/lib/cloudinary-purge';
import { recordPayments } from '@/lib/payment-ledger';
import { prisma } from '@/lib/prisma';
import { PURGE_ERRORS, describePaidPayments, stripeOrNull, type PaidPaymentSummary } from '@/lib/user-purge';

/**
 * Exclusão em lote, pelo admin, de eventos, notícias, banners, sugestões e negócios.
 * (Usuários têm a própria rota, com as regras de propriedade.)
 *
 * Cada item é apagado na sua própria transação: ou apaga inteiro ou não apaga, e os que falharem são
 * relatados sem desfazer os que já foram. A prévia (dryRun) mostra, por item, o que sai junto.
 * Banners com pagamento confirmado gravam o registro financeiro permanente antes de apagar.
 */

export const BULK_ENTITIES = ['event', 'news', 'banner', 'suggestion', 'business', 'post', 'comment'] as const;
export type BulkEntity = (typeof BULK_ENTITIES)[number];
export { BULK_DELETE_MAX } from '@/lib/admin-bulk-limits';
/** Tempo máximo de uma chamada: o que não couber é devolvido como "não processado" (a rota roda no máximo 60 s). */
const TIME_BUDGET_MS = 45_000;

type Db = Prisma.TransactionClient;
type Where = Record<string, unknown>;
type Delegate = { count: (args: { where: Where }) => Promise<number>; deleteMany: (args: { where: Where }) => Promise<{ count: number }> };
const delegate = (db: Db, model: string) => (db as unknown as Record<string, Delegate>)[model];

type SimplePlan = {
  label: string;
  /** Tabelas na ordem de exclusão (filhos antes dos pais). */
  steps: Array<[model: string, where: Where]>;
  imageUrls: string[];
  paidPayments: Array<Parameters<typeof describePaidPayments>[0][number]>;
  openPayments: Array<{ id: string; providerSessionId: string | null; providerPaymentId: string | null }>;
};

const clip = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

async function loadSimplePlan(db: Db, entity: Exclude<BulkEntity, 'business'>, id: string): Promise<SimplePlan | null> {
  const noPayments = { paidPayments: [], openPayments: [] };
  if (entity === 'event') {
    const event = await db.event.findUnique({ where: { id }, select: { title: true, imageUrl: true, galleryUrls: true } });
    if (!event) return null;
    return {
      label: event.title, ...noPayments,
      steps: [['eventFavorite', { eventId: id }], ['eventRating', { eventId: id }], ['event', { id }]],
      imageUrls: [event.imageUrl, ...event.galleryUrls].filter((url): url is string => Boolean(url)),
    };
  }
  if (entity === 'news') {
    const article = await db.newsArticle.findUnique({ where: { id }, select: { title: true, imageUrl: true } });
    if (!article) return null;
    return {
      label: article.title, ...noPayments,
      steps: [['newsCommentReport', { comment: { articleId: id } }], ['newsComment', { articleId: id }], ['newsArticleLike', { articleId: id }], ['newsArticle', { id }]],
      imageUrls: article.imageUrl ? [article.imageUrl] : [],
    };
  }
  if (entity === 'post') {
    // Mesma exclusão do botão "Excluir de vez" da página de moderação: o post e o que depende dele (o banco já apaga em cascata).
    const post = await db.communityPost.findUnique({ where: { id }, select: { content: true, imageUrl: true } });
    if (!post) return null;
    return {
      label: clip(post.content), ...noPayments,
      steps: [['postReport', { postId: id }], ['postReaction', { postId: id }], ['communityPostPreference', { postId: id }], ['postComment', { postId: id, parentId: { not: null } }], ['postComment', { postId: id, parentId: null }], ['communityPost', { id }]],
      imageUrls: post.imageUrl ? [post.imageUrl] : [],
    };
  }
  if (entity === 'comment') {
    const comment = await db.postComment.findUnique({ where: { id }, select: { content: true } });
    if (!comment) return null;
    return { label: clip(comment.content), ...noPayments, steps: [['postComment', { parentId: id }], ['postComment', { id }]], imageUrls: [] };
  }
  if (entity === 'suggestion') {
    const suggestion = await db.suggestion.findUnique({ where: { id }, select: { message: true } });
    if (!suggestion) return null;
    return { label: clip(suggestion.message), ...noPayments, steps: [['suggestion', { id }]], imageUrls: [] };
  }
  const banner = await db.banner.findUnique({ where: { id }, select: { name: true, headline: true, imageUrl: true } });
  if (!banner) return null;
  const payments = await db.adPayment.findMany({
    where: { bannerId: id },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true,
      status: true, paidAt: true, createdAt: true, banner: { select: { name: true, headline: true } },
    },
  });
  return {
    label: banner.headline || banner.name,
    steps: [
      ['analyticsEvent', { targetType: 'banner', targetKey: id }], ['adImpression', { bannerId: id }], ['adCharge', { bannerId: id }],
      ['bannerRegistration', { bannerId: id }], ['adPayment', { bannerId: id }], ['adCouponRedemption', { bannerId: id }], ['banner', { id }],
    ],
    imageUrls: banner.imageUrl ? [banner.imageUrl] : [],
    paidPayments: payments.filter((payment) => payment.status === AdPaymentStatus.PAID || payment.status === AdPaymentStatus.REFUNDED),
    openPayments: payments.filter((payment) => payment.provider === 'STRIPE' && (payment.status === AdPaymentStatus.PENDING || payment.status === AdPaymentStatus.FAILED)),
  };
}

export type BulkPreviewItem = {
  id: string;
  label: string;
  totals: Record<string, number>;
  imageCount: number;
  paidPayments: PaidPaymentSummary[];
  openCheckouts: number;
  /** Só negócios: o que a prévia listou, devolvido na hora de excluir. */
  manifest?: Record<string, string[]>;
};

export async function previewBulkDelete(entity: BulkEntity, ids: string[]) {
  const items: BulkPreviewItem[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    if (entity === 'business') {
      const preview = await previewBusinessPurge(id);
      if (!preview) { missing.push(id); continue; }
      items.push({ id, label: preview.business.name, totals: preview.totals as Record<string, number>, imageCount: preview.imageCount, paidPayments: preview.paidPayments, openCheckouts: preview.openCheckouts, manifest: preview.manifest });
      continue;
    }
    const plan = await loadSimplePlan(prisma, entity, id);
    if (!plan) { missing.push(id); continue; }
    const totals: Record<string, number> = {};
    for (const [model, where] of plan.steps) {
      const count = await delegate(prisma, model).count({ where });
      if (count) totals[model] = (totals[model] ?? 0) + count;
    }
    items.push({ id, label: plan.label, totals, imageCount: plan.imageUrls.length, paidPayments: await describePaidPayments(plan.paidPayments), openCheckouts: plan.openPayments.length });
  }
  return { items, missing };
}

const isWriteConflict = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
const isTimeout = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2028' || error.code === 'P2024');
const TRANSACTION = { maxWait: 10_000, timeout: 20_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
const MAX_ATTEMPTS = 4;

async function purgeSimple(entity: Exclude<BulkEntity, 'business'>, id: string, options: { actorUserId: string; roles: UserRole[]; confirmTestPayments: boolean }) {
  const load = async (tx: Db) => {
    const actor = await tx.user.findUnique({ where: { id: options.actorUserId }, select: { role: true } });
    if (!actor || !options.roles.includes(actor.role)) throw new Error('ACTOR_NOT_ADMIN');
    const plan = await loadSimplePlan(tx, entity, id);
    if (!plan) throw new Error('ITEM_NOT_FOUND');
    return plan;
  };
  try {
    const preflight = await prisma.$transaction(load, TRANSACTION);
    const paid = await describePaidPayments(preflight.paidPayments);
    if (paid.length && !options.confirmTestPayments) throw new Error('PAID_PAYMENTS_ACK_REQUIRED');
    const closed = await closeOpenPayments(preflight.openPayments, stripeOrNull());
    const modes = new Map(paid.map((payment) => [payment.id, payment.mode] as const));
    const checkedPaid = new Set(paid.map((payment) => payment.id));
    const closedOpen = new Set(preflight.openPayments.map((payment) => payment.id));

    for (let attempt = 1; ; attempt += 1) {
      try {
        const outcome = await prisma.$transaction(async (tx) => {
          const plan = await load(tx);
          if (plan.paidPayments.some((payment) => !checkedPaid.has(payment.id)) || plan.openPayments.some((payment) => !closedOpen.has(payment.id))) {
            throw new PurgeBlockedError('PAYMENTS_CHANGED');
          }
          await recordPayments(tx, plan.paidPayments.map((payment) => payment.id), modes);
          const totals: Record<string, number> = {};
          for (const [model, where] of plan.steps) {
            const { count } = await delegate(tx, model).deleteMany({ where });
            if (count) totals[model] = (totals[model] ?? 0) + count;
          }
          return { totals, imageUrls: plan.imageUrls, label: plan.label };
        }, TRANSACTION);
        return { label: outcome.label, totals: outcome.totals, stripeClosed: closed, images: await purgeCloudinaryImages(outcome.imageUrls) };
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

const ERRORS: Record<string, { message: string; status: number }> = {
  ...PURGE_ERRORS,
  ...BUSINESS_PURGE_ERRORS,
  ITEM_NOT_FOUND: { message: 'Item não encontrado (talvez já tenha sido excluído).', status: 404 },
};
const errorMessage = (error: unknown) =>
  (error instanceof Error && ERRORS[error.message]?.message) || 'Não foi possível excluir este item. Nada foi apagado dele.';

export type BulkResult =
  | { id: string; ok: true; label: string; totals: Record<string, number>; images: { deleted: number; leftover: string[] } }
  | { id: string; ok: false; label: string | null; error: string };

export async function executeBulkDelete(options: {
  entity: BulkEntity;
  ids: string[];
  actorUserId: string;
  confirmTestPayments: boolean;
  expected?: Record<string, Partial<Record<string, string[]>>>;
}) {
  const started = Date.now();
  const results: BulkResult[] = [];
  // Exclusão definitiva é só do administrador (moderação usa as ações reversíveis).
  const roles = [UserRole.ADMIN];
  for (const id of options.ids) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      results.push({ id, ok: false, label: null, error: 'Não processado: o tempo da operação acabou. Selecione de novo e continue.' });
      continue;
    }
    try {
      if (options.entity === 'business') {
        const expected = options.expected?.[id];
        if (!expected) throw new Error('PLAN_CHANGED');
        const deleted = await purgeBusiness({ businessId: id, actorUserId: options.actorUserId, expected, confirmTestPayments: options.confirmTestPayments });
        results.push({ id, ok: true, label: id, totals: deleted.totals as Record<string, number>, images: { deleted: deleted.images.deleted, leftover: deleted.images.leftover } });
      } else {
        const deleted = await purgeSimple(options.entity, id, { actorUserId: options.actorUserId, roles, confirmTestPayments: options.confirmTestPayments });
        results.push({ id, ok: true, label: deleted.label, totals: deleted.totals, images: { deleted: deleted.images.deleted, leftover: deleted.images.leftover } });
      }
    } catch (error) {
      if (!(error instanceof Error && ERRORS[error.message])) console.error('Bulk delete item failed', { entity: options.entity, id, message: error instanceof Error ? error.message : 'unknown' });
      results.push({ id, ok: false, label: null, error: errorMessage(error) });
    }
  }
  return results;
}
