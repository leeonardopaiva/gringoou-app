import 'server-only';

import { AdAccountRole, AdCampaignStatus, AdPaymentStatus, BusinessMemberRole, CommunityGroupMemberRole, CommunityGroupMembershipStatus, Prisma, UserRole } from '@prisma/client';
import type Stripe from 'stripe';
import { PurgeBlockedError, closeOpenPayments } from '@/lib/ads/checkout-closing';
import { blocksDeletion, detectPaymentMode, type PaymentMode } from '@/lib/ads/payment-mode';
import { getStripe } from '@/lib/ads/server';
import { purgeCloudinaryImages } from '@/lib/cloudinary-purge';
import { refreshBusinessRating, refreshEventRating } from '@/lib/place-engagement';
import { recordPayments } from '@/lib/payment-ledger';
import { prisma } from '@/lib/prisma';

/**
 * Exclusão total e permanente de um usuário pelo admin (diferente da exclusão pelo próprio usuário,
 * em lib/user-deletion.ts, que anonimiza históricos).
 *
 * Prévia e execução usam a MESMA coleta (collectUserPurge): ela monta, por tabela, o filtro do que
 * será apagado. A prévia conta com esses filtros; a execução apaga com eles, dentro de uma única
 * transação. As tabelas são apagadas de baixo para cima (filhos antes dos pais), para a contagem não
 * ser engolida pelas cascatas do banco.
 */

type Db = Prisma.TransactionClient;

/** Ordem de exclusão. A chave é o nome do modelo no Prisma Client. */
const PURGE_ORDER = [
  'analyticsEvent', 'adImpression', 'adCharge', 'bannerRegistration', 'adPayment', 'adCouponRedemption', 'adNotification',
  'banner', 'adAccountUser', 'adAccount',
  'messageReport', 'conversationState', 'marketplaceMessage', 'marketplaceConversation',
  'marketplaceFavorite', 'marketplaceModerationLog', 'marketplaceItem',
  'newsCommentReport', 'newsComment', 'newsArticleLike',
  'communityPostPreference', 'postReaction', 'postReport', 'postComment', 'communityPost',
  'jobComment', 'job', 'housingComment', 'housing',
  'communityGroupMember', 'communityGroupReport', 'communityGroup',
  'eventFavorite', 'eventRating', 'event',
  'businessFavorite', 'businessRating', 'businessMember', 'businessSlugRedirect', 'business',
  'friendRequest', 'userBlock', 'userMute', 'suggestion', 'inviteUsage', 'invite', 'waitlistEntry',
  'verificationToken', 'account', 'session', 'emailChangeToken', 'passwordResetToken', 'phoneVerificationCode',
] as const;

export type PurgeModel = (typeof PURGE_ORDER)[number] | 'user';

type Where = Record<string, unknown>;
export type PurgeWheres = Record<(typeof PURGE_ORDER)[number], Where>;

type Delegate = {
  count: (args: { where: Where }) => Promise<number>;
  deleteMany: (args: { where: Where }) => Promise<{ count: number }>;
};
const delegate = (db: Db, model: string) => (db as unknown as Record<string, Delegate>)[model];

/** Tabelas em que dá para separar o que é de outra pessoa: coluna do dono. */
const OWNER_FIELD: Partial<Record<(typeof PURGE_ORDER)[number], string>> = {
  communityPost: 'authorId', postComment: 'authorId', postReaction: 'authorId', jobComment: 'authorId',
  housingComment: 'authorId', event: 'createdById', job: 'createdById', marketplaceMessage: 'senderId',
  marketplaceFavorite: 'userId', businessFavorite: 'userId', businessRating: 'userId', businessMember: 'userId',
  eventFavorite: 'userId', eventRating: 'userId', communityGroupMember: 'userId', adAccountUser: 'userId',
  inviteUsage: 'userId',
};

/** O que, dentro do que será apagado, pertence a quem NÃO está sendo excluído. */
function othersWhere(model: (typeof PURGE_ORDER)[number], eligibleIds: string[]): Where | null {
  // Conversa apagada leva as mensagens da outra ponta: conta quando a outra pessoa não está saindo.
  if (model === 'marketplaceConversation') return { OR: [{ buyerId: { notIn: eligibleIds } }, { sellerId: { notIn: eligibleIds } }] };
  const field = OWNER_FIELD[model];
  return field ? { [field]: { notIn: eligibleIds } } : null;
}

const ROLE_RANK: Record<AdAccountRole, number> = { BUSINESS_ADMIN: 3, ADMIN: 2, EDITOR: 1, VIEWER: 0 };

const personLabel = (person: { name: string | null; username: string | null; email: string | null }) =>
  person.name || person.username || person.email || 'Usuário';

const sameEmail = (a: string | null | undefined, b: string) => a?.trim().toLowerCase() === b;

type CommentRow = { id: string; authorId: string; container: string };

/**
 * Comentários que serão apagados: os que estão dentro do conteúdo apagado, os do usuário e as respostas
 * penduradas neles (o banco apaga em cascata). Resposta de ADMIN em conteúdo que continua no ar é solta
 * (vira comentário principal) em vez de apagada.
 */
async function collectComments(
  db: Db,
  model: 'postComment' | 'jobComment' | 'housingComment',
  containerField: 'postId' | 'jobId' | 'housingId',
  containerIds: string[],
  userId: string,
  adminIds: Set<string>,
) {
  const containers = new Set(containerIds);
  const query = async (where: Where): Promise<CommentRow[]> => {
    const rows = await (db as unknown as Record<string, { findMany: (args: unknown) => Promise<Array<Record<string, string>>> }>)[model]
      .findMany({ where, select: { id: true, authorId: true, [containerField]: true } });
    return rows.map((row) => ({ id: row.id, authorId: row.authorId, container: row[containerField] }));
  };

  const doomed = new Set<string>();
  const detach: string[] = [];
  let frontier = (await query({ OR: [{ [containerField]: { in: containerIds } }, { authorId: userId }] })).map((row) => row.id);
  frontier.forEach((id) => doomed.add(id));
  while (frontier.length) {
    const replies = await query({ parentId: { in: frontier } });
    frontier = [];
    for (const reply of replies) {
      if (doomed.has(reply.id)) continue;
      if (adminIds.has(reply.authorId) && !containers.has(reply.container)) {
        detach.push(reply.id);
        continue;
      }
      doomed.add(reply.id);
      frontier.push(reply.id);
    }
  }
  return { ids: Array.from(doomed), detach };
}

export type CollectOptions = {
  /** Prévia da exclusão em massa: outros selecionados contam como "também serão excluídos". */
  coDeletedUserIds?: string[];
  /** Selecionados na mesma operação: evita passar a propriedade para quem também vai sair. */
  batchUserIds?: string[];
  /** Negócios com outro dono que o admin marcou para apagar também. */
  deleteBusinessIds?: string[];
  /** Entrega tudo o que for do usuário (negócios, grupos, eventos, vagas, moradias, contas Ads) a esta pessoa. */
  transferToUserId?: string;
  /** Administradores já conhecidos (evita repetir a consulta para cada usuário). */
  adminIds?: Set<string>;
};

/** Entidades raiz do que será apagado. A execução só pode apagar o que a prévia listou. */
export const MANIFEST_KEYS = [
  'business', 'communityGroup', 'adAccount', 'banner', 'marketplaceConversation',
  'event', 'job', 'housing', 'marketplaceItem', 'communityPost',
] as const;
export type PurgeManifest = Record<(typeof MANIFEST_KEYS)[number], string[]>;

export const emptyManifest = (): PurgeManifest =>
  Object.fromEntries(MANIFEST_KEYS.map((key) => [key, [] as string[]])) as PurgeManifest;

export const mergeManifests = (list: PurgeManifest[]): PurgeManifest => {
  const merged = emptyManifest();
  for (const key of MANIFEST_KEYS) merged[key] = Array.from(new Set(list.flatMap((item) => item[key]))).sort();
  return merged;
};

/** O que a execução apagaria e a prévia não listou. Vazio quando tudo bate. */
export function unexpectedInManifest(actual: PurgeManifest, expected: Partial<Record<string, string[]>>) {
  const extra: string[] = [];
  for (const key of MANIFEST_KEYS) {
    const allowed = new Set(expected[key] ?? []);
    const count = actual[key].filter((id) => !allowed.has(id)).length;
    if (count) extra.push(`${key}: ${count}`);
  }
  return extra;
}

export async function collectUserPurge(db: Db, userId: string, options: CollectOptions = {}) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, username: true, email: true, role: true },
  });
  if (!user) return null;

  const gone = new Set([userId, ...(options.coDeletedUserIds ?? [])]);
  const batch = new Set(options.batchUserIds ?? []);
  const alsoDelete = new Set(options.deleteBusinessIds ?? []);
  const email = user.email?.trim().toLowerCase() || null;
  const adminIds = options.adminIds
    ?? new Set((await db.user.findMany({ where: { role: UserRole.ADMIN }, select: { id: true } })).map((item) => item.id));

  let transferTarget: { id: string; label: string } | null = null;
  if (options.transferToUserId) {
    // Quem recebe não pode estar saindo junto, nem ser o próprio usuário.
    if (gone.has(options.transferToUserId) || batch.has(options.transferToUserId)) throw new Error('INVALID_TRANSFER_TARGET');
    const target = await db.user.findUnique({ where: { id: options.transferToUserId }, select: { name: true, username: true, email: true } });
    if (!target) throw new Error('TRANSFER_TARGET_NOT_FOUND');
    transferTarget = { id: options.transferToUserId, label: personLabel(target) };
  }

  // ---------- Negócios ----------
  const createdBusinesses = await db.business.findMany({
    where: { createdById: userId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, name: true,
      members: {
        where: { role: BusinessMemberRole.OWNER, userId: { not: userId } },
        orderBy: { createdAt: 'asc' },
        select: { userId: true, user: { select: { name: true, username: true, email: true } } },
      },
    },
  });
  const businessIds: string[] = [];
  const deletedBusinesses: Array<{ id: string; name: string; sharedOwner: string | null }> = [];
  const preservedBusinesses: Array<{ id: string; name: string; heirId: string; heirLabel: string }> = [];
  for (const business of createdBusinesses) {
    if (transferTarget) {
      preservedBusinesses.push({ id: business.id, name: business.name, heirId: transferTarget.id, heirLabel: transferTarget.label });
      continue;
    }
    const survivors = business.members.filter((member) => !gone.has(member.userId));
    const heir = survivors.find((member) => !batch.has(member.userId)) ?? survivors[0];
    if (heir && !alsoDelete.has(business.id)) {
      preservedBusinesses.push({ id: business.id, name: business.name, heirId: heir.userId, heirLabel: personLabel(heir.user) });
    } else {
      businessIds.push(business.id);
      deletedBusinesses.push({ id: business.id, name: business.name, sharedOwner: heir ? personLabel(heir.user) : null });
    }
  }
  const deletedBusinessSet = new Set(businessIds);

  // ---------- Contas Ads ----------
  const accounts = await db.adAccount.findMany({
    where: { OR: [{ users: { some: { userId } } }, { businessId: { in: businessIds } }] },
    select: {
      id: true, name: true, businessId: true,
      users: { orderBy: { createdAt: 'asc' }, select: { userId: true, role: true, user: { select: { name: true, username: true, email: true } } } },
    },
  });
  const adAccountIds: string[] = [];
  const deletedAdAccounts: Array<{ id: string; name: string; reason: 'SOLE_MEMBER' | 'BUSINESS_DELETED'; otherMembers: number }> = [];
  /** addMember: o sucessor ainda não é membro da conta e entra como administrador principal. */
  const keptAdAccounts: Array<{ id: string; name: string; promoteUserId: string | null; promoteLabel: string | null; addMember: boolean }> = [];
  const preservedById = new Map(preservedBusinesses.map((business) => [business.id, business]));
  for (const account of accounts) {
    const others = account.users.filter((member) => !gone.has(member.userId));
    const businessDeleted = Boolean(account.businessId && deletedBusinessSet.has(account.businessId));
    if (businessDeleted) {
      adAccountIds.push(account.id);
      deletedAdAccounts.push({ id: account.id, name: account.name, reason: 'BUSINESS_DELETED', otherMembers: others.length });
      continue;
    }
    if (others.length === 0) {
      // Sem outro membro: a conta acompanha o negócio que continua no ar, ou vai para quem recebe a transferência.
      const preservedBusiness = account.businessId ? preservedById.get(account.businessId) : undefined;
      const successor = transferTarget ?? (preservedBusiness ? { id: preservedBusiness.heirId, label: preservedBusiness.heirLabel } : null);
      if (successor) {
        keptAdAccounts.push({ id: account.id, name: account.name, promoteUserId: successor.id, promoteLabel: successor.label, addMember: true });
      } else {
        adAccountIds.push(account.id);
        deletedAdAccounts.push({ id: account.id, name: account.name, reason: 'SOLE_MEMBER', otherMembers: 0 });
      }
      continue;
    }
    // Falta administrador principal: promove o membro mais antigo entre os de maior papel.
    const needsPromotion = !others.some((member) => member.role === AdAccountRole.BUSINESS_ADMIN);
    const heir = needsPromotion
      ? [...others].sort((a, b) => Number(batch.has(a.userId)) - Number(batch.has(b.userId)) || ROLE_RANK[b.role] - ROLE_RANK[a.role])[0]
      : null;
    keptAdAccounts.push({ id: account.id, name: account.name, promoteUserId: heir?.userId ?? null, promoteLabel: heir ? personLabel(heir.user) : null, addMember: false });
  }

  // Banners: das contas apagadas e os sem conta cujo anunciante é o usuário. Institucionais não têm anunciante.
  const bannerIds = (await db.banner.findMany({
    where: { OR: [{ adAccountId: { in: adAccountIds } }, { adAccountId: null, createdById: userId }] },
    select: { id: true },
  })).map((item) => item.id);

  // ---------- Grupos ----------
  // Grupo com outro administrador aprovado continua no ar e passa para ele.
  const createdGroups = await db.communityGroup.findMany({
    where: { createdById: userId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, name: true,
      members: {
        where: { userId: { not: userId }, status: CommunityGroupMembershipStatus.APPROVED, role: { in: [CommunityGroupMemberRole.OWNER, CommunityGroupMemberRole.ADMIN] } },
        orderBy: { createdAt: 'asc' },
        select: { userId: true, role: true, user: { select: { name: true, username: true, email: true } } },
      },
    },
  });
  const deletedGroups: Array<{ id: string; name: string }> = [];
  const preservedGroups: Array<{ id: string; name: string; heirId: string; heirLabel: string }> = [];
  for (const group of createdGroups) {
    if (transferTarget) {
      preservedGroups.push({ id: group.id, name: group.name, heirId: transferTarget.id, heirLabel: transferTarget.label });
      continue;
    }
    const heir = group.members
      .filter((member) => !gone.has(member.userId))
      .sort((a, b) => Number(batch.has(a.userId)) - Number(batch.has(b.userId))
        || Number(b.role === CommunityGroupMemberRole.OWNER) - Number(a.role === CommunityGroupMemberRole.OWNER))[0];
    if (heir) preservedGroups.push({ id: group.id, name: group.name, heirId: heir.userId, heirLabel: personLabel(heir.user) });
    else deletedGroups.push({ id: group.id, name: group.name });
  }
  const groupIds = deletedGroups.map((item) => item.id);

  // ---------- Conteúdo ----------
  const ids = (rows: Array<{ id: string }>) => rows.map((item) => item.id);
  const postIds = ids(await db.communityPost.findMany({
    where: { OR: [{ authorId: userId }, { businessAuthorId: { in: businessIds } }, { groupId: { in: groupIds } }] },
    select: { id: true },
  }));
  // Com transferência, eventos, vagas e moradias do usuário mudam de dono em vez de serem apagados.
  const own = transferTarget ? [] : [{ createdById: userId }];
  const eventIds = ids(await db.event.findMany({ where: { OR: [...own, { businessId: { in: businessIds } }] }, select: { id: true } }));
  const jobIds = ids(await db.job.findMany({ where: { OR: [...own, { businessId: { in: businessIds } }] }, select: { id: true } }));
  const housingIds = transferTarget ? [] : ids(await db.housing.findMany({ where: { createdById: userId }, select: { id: true } }));
  const transferred = transferTarget
    ? {
      event: ids(await db.event.findMany({ where: { createdById: userId, id: { notIn: eventIds } }, select: { id: true } })),
      job: ids(await db.job.findMany({ where: { createdById: userId, id: { notIn: jobIds } }, select: { id: true } })),
      housing: ids(await db.housing.findMany({ where: { createdById: userId }, select: { id: true } })),
    }
    : { event: [] as string[], job: [] as string[], housing: [] as string[] };
  const itemIds = ids(await db.marketplaceItem.findMany({ where: { createdById: userId }, select: { id: true } }));
  const conversationIds = ids(await db.marketplaceConversation.findMany({
    where: { OR: [{ buyerId: userId }, { sellerId: userId }, { itemId: { in: itemIds } }, { businessId: { in: businessIds } }] },
    select: { id: true },
  }));
  const postComments = await collectComments(db, 'postComment', 'postId', postIds, userId, adminIds);
  const jobComments = await collectComments(db, 'jobComment', 'jobId', jobIds, userId, adminIds);
  const housingComments = await collectComments(db, 'housingComment', 'housingId', housingIds, userId, adminIds);
  const newsCommentIds = ids(await db.newsComment.findMany({ where: { authorId: userId }, select: { id: true } }));

  // ---------- Registros ligados ao e-mail ----------
  const insensitive = (value: string) => ({ equals: value, mode: 'insensitive' as const });
  const waitlistIds: string[] = [];
  const verificationTokens: string[] = [];
  const couponIds: string[] = [];
  const emailInviteIds: string[] = [];
  if (email) {
    // O filtro "insensitive" do banco trata "_" como curinga; por isso a conferência exata em seguida.
    waitlistIds.push(...ids((await db.waitlistEntry.findMany({ where: { email: insensitive(email) }, select: { id: true, email: true } })).filter((row) => sameEmail(row.email, email))));
    verificationTokens.push(...(await db.verificationToken.findMany({ where: { identifier: insensitive(email) }, select: { token: true, identifier: true } })).filter((row) => sameEmail(row.identifier, email)).map((row) => row.token));
    couponIds.push(...ids((await db.adCoupon.findMany({ where: { assignedEmail: insensitive(email) }, select: { id: true, assignedEmail: true } })).filter((row) => sameEmail(row.assignedEmail, email))));
    emailInviteIds.push(...ids((await db.invite.findMany({ where: { email: insensitive(email) }, select: { id: true, email: true } })).filter((row) => sameEmail(row.email, email))));
  }
  // Convites criados por OUTRAS pessoas para este e-mail ficam, com os usos: só o e-mail é solto deles.
  const inviteIds = ids(await db.invite.findMany({ where: { createdById: userId }, select: { id: true } }));

  const inList = (field: string, list: string[]) => ({ [field]: { in: list } });
  const either = (...clauses: Where[]) => ({ OR: clauses });
  const mine = { userId };
  const ofBanner = either(inList('bannerId', bannerIds), mine);

  const wheres: PurgeWheres = {
    analyticsEvent: either(mine, { targetType: 'banner', targetKey: { in: bannerIds } }),
    // Só os de campanhas que somem. Nas que continuam, a ligação com o usuário é solta pelo banco (SetNull)
    // e os números do anunciante, inclusive o gasto, ficam como estão.
    adImpression: inList('bannerId', bannerIds),
    adCharge: inList('bannerId', bannerIds),
    bannerRegistration: ofBanner,
    adPayment: inList('bannerId', bannerIds),
    // Os usos dos cupons atribuídos ao e-mail do usuário ficam; os demais somem com a campanha ou a conta.
    adCouponRedemption: { AND: [either(inList('bannerId', bannerIds), inList('adAccountId', adAccountIds)), { couponId: { notIn: couponIds } }] },
    // Inclui os avisos de mensagem em contas que ficam, pois citam o nome e o texto de quem escreveu.
    adNotification: either(inList('adAccountId', adAccountIds), inList('href', conversationIds.map((id) => `/ads/inbox?conversation=${id}`))),
    banner: inList('id', bannerIds),
    adAccountUser: either(inList('adAccountId', adAccountIds), mine),
    adAccount: inList('id', adAccountIds),
    messageReport: either({ reporterId: userId }, { reportedUserId: userId }),
    conversationState: either(inList('conversationId', conversationIds), mine),
    marketplaceMessage: either(inList('conversationId', conversationIds), { senderId: userId }),
    marketplaceConversation: inList('id', conversationIds),
    marketplaceFavorite: either(inList('itemId', itemIds), mine),
    marketplaceModerationLog: inList('itemId', itemIds),
    marketplaceItem: inList('id', itemIds),
    newsCommentReport: either(inList('commentId', newsCommentIds), { reporterId: userId }),
    newsComment: inList('id', newsCommentIds),
    newsArticleLike: mine,
    communityPostPreference: either(inList('postId', postIds), mine),
    postReaction: either(inList('postId', postIds), { authorId: userId }),
    postReport: either(inList('postId', postIds), { authorId: userId }),
    postComment: inList('id', postComments.ids),
    communityPost: inList('id', postIds),
    jobComment: inList('id', jobComments.ids),
    job: inList('id', jobIds),
    housingComment: inList('id', housingComments.ids),
    housing: inList('id', housingIds),
    communityGroupMember: either(inList('groupId', groupIds), mine),
    communityGroupReport: either(inList('groupId', groupIds), { reporterId: userId }),
    communityGroup: inList('id', groupIds),
    eventFavorite: either(inList('eventId', eventIds), mine),
    eventRating: either(inList('eventId', eventIds), mine),
    event: inList('id', eventIds),
    businessFavorite: either(inList('businessId', businessIds), mine),
    businessRating: either(inList('businessId', businessIds), mine),
    businessMember: either(inList('businessId', businessIds), mine),
    businessSlugRedirect: inList('businessId', businessIds),
    business: inList('id', businessIds),
    friendRequest: either({ requesterId: userId }, { recipientId: userId }),
    userBlock: either({ blockerId: userId }, { blockedId: userId }),
    userMute: either(mine, { mutedUserId: userId }),
    suggestion: mine,
    inviteUsage: either(inList('inviteId', inviteIds), mine),
    invite: inList('id', inviteIds),
    waitlistEntry: inList('id', waitlistIds),
    verificationToken: inList('token', verificationTokens),
    account: mine,
    session: mine,
    emailChangeToken: mine,
    passwordResetToken: mine,
    phoneVerificationCode: mine,
  };

  // ---------- Ajustes no que sobrevive ----------
  const ratedBusinessIds = (await db.businessRating.findMany({ where: { userId, businessId: { notIn: businessIds } }, select: { businessId: true } })).map((row) => row.businessId);
  const ratedEventIds = (await db.eventRating.findMany({ where: { userId, eventId: { notIn: eventIds } }, select: { eventId: true } })).map((row) => row.eventId);
  const usedInviteIds = (await db.inviteUsage.findMany({ where: { userId, inviteId: { notIn: inviteIds } }, select: { inviteId: true } })).map((row) => row.inviteId);
  // Campanhas de terceiros que levam a um anúncio do marketplace que vai sumir.
  const orphanedCampaignIds = ids(await db.banner.findMany({ where: { marketplaceItemId: { in: itemIds }, id: { notIn: bannerIds } }, select: { id: true } }));

  const payments = await db.adPayment.findMany({
    where: { bannerId: { in: bannerIds } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, provider: true, providerSessionId: true, providerPaymentId: true, amountCents: true, currency: true,
      status: true, paidAt: true, createdAt: true, banner: { select: { name: true, headline: true } },
    },
  });

  return {
    user,
    wheres,
    deletedBusinesses,
    preservedBusinesses,
    deletedGroups,
    preservedGroups,
    deletedAdAccounts,
    keptAdAccounts,
    detachedAdminReplies: { postComment: postComments.detach, jobComment: jobComments.detach, housingComment: housingComments.detach },
    ratedBusinessIds,
    ratedEventIds,
    usedInviteIds,
    orphanedCampaignIds,
    unlinkedCouponIds: couponIds,
    unlinkedInviteIds: emailInviteIds,
    transferred,
    transferTo: transferTarget,
    roots: {
      business: businessIds, communityGroup: groupIds, adAccount: adAccountIds, banner: bannerIds,
      marketplaceConversation: conversationIds, event: eventIds, job: jobIds, housing: housingIds,
      marketplaceItem: itemIds, communityPost: postIds,
    } satisfies PurgeManifest,
    // Dinheiro que chegou a se mover, mesmo que depois reembolsado.
    paidPayments: payments.filter((payment) => payment.status === AdPaymentStatus.PAID || payment.status === AdPaymentStatus.REFUNDED),
    openPayments: payments.filter((payment) => payment.provider === 'STRIPE' && (payment.status === AdPaymentStatus.PENDING || payment.status === AdPaymentStatus.FAILED)),
  };
}

export type UserPurgePlan = NonNullable<Awaited<ReturnType<typeof collectUserPurge>>>;

export const stripeOrNull = (): Stripe | null => {
  try {
    return getStripe();
  } catch {
    return null;
  }
};

/** `real`: dinheiro de verdade (produção ou origem não confirmada). Nunca bloqueia: o registro financeiro permanente (PaymentRecord) é gravado antes de apagar. */
export type PaidPaymentSummary = { id: string; reference: string; campaign: string; amountCents: number; currency: string; paidAt: string; refunded: boolean; mode: PaymentMode; real: boolean; blocked: boolean };

export async function describePaidPayments(payments: UserPurgePlan['paidPayments']): Promise<PaidPaymentSummary[]> {
  const stripe = stripeOrNull();
  const summaries: PaidPaymentSummary[] = [];
  for (let start = 0; start < payments.length; start += 5) {
    summaries.push(...await Promise.all(payments.slice(start, start + 5).map(async (payment) => {
      const mode = await detectPaymentMode(payment, stripe);
      return {
        id: payment.id,
        reference: payment.providerPaymentId ?? payment.providerSessionId ?? payment.id,
        campaign: payment.banner.headline || payment.banner.name,
        amountCents: payment.amountCents,
        currency: payment.currency,
        paidAt: (payment.paidAt ?? payment.createdAt).toISOString(),
        refunded: payment.status === AdPaymentStatus.REFUNDED,
        mode,
        real: blocksDeletion(mode),
        blocked: false,
      };
    })));
  }
  return summaries;
}

const uniqueBy = <T extends { id: string }>(list: T[]) => Array.from(new Map(list.map((item) => [item.id, item])).values());

/** Tempo que a prévia pode levar. Passou disso, recusa em vez de ficar pendurada até a rota ser cortada. */
const PREVIEW_BUDGET_MS = 30_000;
/** Consultas simultâneas da prévia (cada uma usa uma conexão do pool). */
const PREVIEW_CONCURRENCY = 4;

async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Prévia de um ou vários usuários. Os totais são a união dos filtros de cada um, então um item
 * compartilhado entre selecionados conta uma vez só. Administradores ficam de fora ("protegidos").
 *
 * Roda fora de transação e com algumas consultas ao mesmo tempo: a prévia é só leitura e a execução
 * confere o que vai apagar contra o `manifest` devolvido aqui, então não precisa de um retrato único do banco.
 */
export async function previewUserPurge(userIds: string[], deleteBusinessIds: string[] = [], transferToUserId?: string, db: Db = prisma, budgetMs = PREVIEW_BUDGET_MS) {
  const startedAt = Date.now();
  const checkTime = () => {
    if (Date.now() - startedAt > budgetMs) throw new Error('OPERATION_TIMEOUT');
  };

  const targets = await db.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, username: true, email: true, role: true },
  });
  const protectedUsers = targets.filter((user) => user.role === UserRole.ADMIN);
  const eligible = targets.filter((user) => user.role !== UserRole.ADMIN);
  const eligibleIds = eligible.map((user) => user.id);
  const adminIds = new Set(protectedUsers.map((user) => user.id));
  for (const admin of await db.user.findMany({ where: { role: UserRole.ADMIN }, select: { id: true } })) adminIds.add(admin.id);

  const plans = (await mapLimit(eligible, PREVIEW_CONCURRENCY, async (user) => {
    checkTime();
    return collectUserPurge(db, user.id, { coDeletedUserIds: eligibleIds, batchUserIds: eligibleIds, deleteBusinessIds, transferToUserId, adminIds });
  })).filter((plan): plan is UserPurgePlan => Boolean(plan));

  const totals: Partial<Record<PurgeModel, number>> = {};
  const others: Partial<Record<PurgeModel, number>> = {};
  if (plans.length) {
    totals.user = plans.length;
    await mapLimit([...PURGE_ORDER], PREVIEW_CONCURRENCY, async (model) => {
      checkTime();
      const where = { OR: plans.map((plan) => plan.wheres[model]) };
      const total = await delegate(db, model).count({ where });
      if (!total) return;
      totals[model] = total;
      const foreign = othersWhere(model, eligibleIds);
      if (!foreign) return;
      const fromOthers = await delegate(db, model).count({ where: { AND: [where, foreign] } });
      if (fromOthers) others[model] = fromOthers;
    });
  }

  const deletedBusinesses = uniqueBy(plans.flatMap((plan) => plan.deletedBusinesses));
  const deletedBusinessIds = new Set(deletedBusinesses.map((business) => business.id));
  const deletedAdAccounts = uniqueBy(plans.flatMap((plan) => plan.deletedAdAccounts));
  const deletedAccountIds = new Set(deletedAdAccounts.map((account) => account.id));

  const deletedGroups = uniqueBy(plans.flatMap((plan) => plan.deletedGroups));
  const deletedGroupIds = new Set(deletedGroups.map((group) => group.id));
  checkTime();
  const paidPayments = await describePaidPayments(uniqueBy(plans.flatMap((plan) => plan.paidPayments)));
  const blockedIds = new Set(paidPayments.filter((payment) => payment.blocked).map((payment) => payment.id));

  return {
    users: eligible.map((user) => {
      const plan = plans.find((item) => item.user.id === user.id);
      return {
        id: user.id,
        label: personLabel(user),
        email: user.email,
        role: user.role,
        businesses: plan?.deletedBusinesses.length ?? 0,
        adAccounts: plan?.deletedAdAccounts.length ?? 0,
        paidPayments: plan?.paidPayments.length ?? 0,
        blocked: Boolean(plan?.paidPayments.some((payment) => blockedIds.has(payment.id))),
      };
    }),
    protectedUsers: protectedUsers.map((user) => ({ id: user.id, label: personLabel(user), email: user.email })),
    totals,
    others,
    deletedBusinesses,
    preservedBusinesses: uniqueBy(plans.flatMap((plan) => plan.preservedBusinesses)).filter((business) => !deletedBusinessIds.has(business.id)),
    deletedGroups,
    preservedGroups: uniqueBy(plans.flatMap((plan) => plan.preservedGroups)).filter((group) => !deletedGroupIds.has(group.id)),
    deletedAdAccounts,
    keptAdAccounts: uniqueBy(plans.flatMap((plan) => plan.keptAdAccounts)).filter((account) => !deletedAccountIds.has(account.id)),
    paidPayments,
    openCheckouts: uniqueBy(plans.flatMap((plan) => plan.openPayments)).length,
    pausedCampaigns: new Set(plans.flatMap((plan) => plan.orphanedCampaignIds)).size,
    keptAdminReplies: new Set(plans.flatMap((plan) => Object.values(plan.detachedAdminReplies).flat())).size,
    /** Cupons e convites de outras pessoas que ficam, só sem o e-mail do usuário. */
    unlinkedCoupons: new Set(plans.flatMap((plan) => plan.unlinkedCouponIds)).size,
    unlinkedInvites: new Set(plans.flatMap((plan) => plan.unlinkedInviteIds)).size,
    transferTo: plans[0]?.transferTo ?? null,
    /** Lista do que será apagado. O cliente devolve na execução, que recusa apagar algo fora dela. */
    manifest: mergeManifests(plans.map((plan) => plan.roots)),
  };
}

export type UserPurgePreview = Awaited<ReturnType<typeof previewUserPurge>>;

/** Modelos apagados que guardam imagens, com as colunas. */
const IMAGE_FIELDS: Array<[(typeof PURGE_ORDER)[number] | 'user', string[]]> = [
  ['user', ['image', 'coverImageUrl', 'galleryUrls']],
  ['business', ['imageUrl', 'galleryUrls']],
  ['event', ['imageUrl', 'galleryUrls']],
  ['job', ['imageUrl', 'galleryUrls']],
  ['housing', ['imageUrl', 'galleryUrls']],
  ['communityPost', ['imageUrl']],
  ['communityGroup', ['imageUrl', 'coverImageUrl']],
  ['marketplaceItem', ['imageUrl', 'galleryUrls']],
  ['banner', ['imageUrl']],
  ['adAccount', ['logoUrl']],
];

/** Endereços das imagens do conteúdo que o plano vai apagar (ler antes de apagar). */
async function collectImageUrls(db: Db, plan: UserPurgePlan) {
  const urls = new Set<string>();
  for (const [model, fields] of IMAGE_FIELDS) {
    const rows = await (db as unknown as Record<string, { findMany: (args: unknown) => Promise<Array<Record<string, unknown>>> }>)[model].findMany({
      where: model === 'user' ? { id: plan.user.id } : plan.wheres[model],
      select: Object.fromEntries(fields.map((field) => [field, true])),
    });
    for (const row of rows) {
      for (const value of Object.values(row).flat()) if (typeof value === 'string' && value) urls.add(value);
    }
  }
  return Array.from(urls);
}

/** Cupom que era do e-mail do usuário continua, mas não casa com ninguém: ninguém o resgata sem querer. */
export const REMOVED_COUPON_EMAIL = 'removed-user@invalid';
/** Marca nos usos de cupom (sem chave estrangeira) de quem foi excluído. */
export const REMOVED_USER_MARK = 'deleted-user';

async function applyUserPurge(tx: Db, plan: UserPurgePlan, modes: Map<string, PaymentMode>) {
  const userId = plan.user.id;
  // Antes de apagar qualquer pagamento confirmado, garante o registro financeiro permanente.
  await recordPayments(tx, plan.paidPayments.map((payment) => payment.id), modes);
  for (const [model, list] of Object.entries(plan.detachedAdminReplies)) {
    if (list.length) await (tx as unknown as Record<string, { updateMany: (args: unknown) => Promise<unknown> }>)[model].updateMany({ where: { id: { in: list } }, data: { parentId: null } });
  }
  for (const business of plan.preservedBusinesses) {
    await tx.business.update({ where: { id: business.id }, data: { createdById: business.heirId }, select: { id: true } });
    await tx.businessMember.updateMany({ where: { businessId: business.id, userId: business.heirId }, data: { role: BusinessMemberRole.OWNER } });
    await tx.businessMember.createMany({ data: [{ businessId: business.id, userId: business.heirId, role: BusinessMemberRole.OWNER }], skipDuplicates: true });
  }
  for (const group of plan.preservedGroups) {
    await tx.communityGroup.update({ where: { id: group.id }, data: { createdById: group.heirId }, select: { id: true } });
    await tx.communityGroupMember.updateMany({ where: { groupId: group.id, userId: group.heirId }, data: { role: CommunityGroupMemberRole.OWNER } });
    await tx.communityGroupMember.createMany({ data: [{ groupId: group.id, userId: group.heirId, role: CommunityGroupMemberRole.OWNER }], skipDuplicates: true });
  }
  for (const account of plan.keptAdAccounts) {
    if (!account.promoteUserId) continue;
    await tx.adAccountUser.upsert({
      where: { adAccountId_userId: { adAccountId: account.id, userId: account.promoteUserId } },
      create: { adAccountId: account.id, userId: account.promoteUserId, role: AdAccountRole.BUSINESS_ADMIN },
      update: { role: AdAccountRole.BUSINESS_ADMIN },
      select: { id: true },
    });
  }
  if (plan.transferTo) {
    const data = { createdById: plan.transferTo.id };
    if (plan.transferred.event.length) await tx.event.updateMany({ where: { id: { in: plan.transferred.event } }, data });
    if (plan.transferred.job.length) await tx.job.updateMany({ where: { id: { in: plan.transferred.job } }, data });
    if (plan.transferred.housing.length) await tx.housing.updateMany({ where: { id: { in: plan.transferred.housing } }, data });
  }
  if (plan.orphanedCampaignIds.length) {
    await tx.banner.updateMany({ where: { id: { in: plan.orphanedCampaignIds }, campaignStatus: AdCampaignStatus.ACTIVE }, data: { campaignStatus: AdCampaignStatus.PAUSED } });
    await tx.banner.updateMany({ where: { id: { in: plan.orphanedCampaignIds } }, data: { isActive: false, marketplaceItemId: null } });
  }

  const totals: Partial<Record<PurgeModel, number>> = {};
  for (const model of PURGE_ORDER) {
    const { count } = await delegate(tx, model).deleteMany({ where: plan.wheres[model] });
    if (count) totals[model] = count;
  }

  // Vínculos sem chave estrangeira em registros que são da plataforma ou de terceiros.
  await tx.utmRule.updateMany({ where: { updatedById: userId }, data: { updatedById: null } });
  await tx.adPlanConfig.updateMany({ where: { updatedById: userId }, data: { updatedById: null } });
  await tx.adCoupon.updateMany({ where: { createdById: userId }, data: { createdById: null } });
  await tx.marketplaceItem.updateMany({ where: { moderatedById: userId }, data: { moderatedById: null } });
  // Cupons e convites que são de outras pessoas ficam; só o e-mail e o nome do usuário saem deles.
  if (plan.unlinkedCouponIds.length) await tx.adCoupon.updateMany({ where: { id: { in: plan.unlinkedCouponIds } }, data: { assignedEmail: REMOVED_COUPON_EMAIL } });
  if (plan.unlinkedInviteIds.length) await tx.invite.updateMany({ where: { id: { in: plan.unlinkedInviteIds } }, data: { email: null } });
  await tx.adCouponRedemption.updateMany({ where: { userId }, data: { userId: REMOVED_USER_MARK } });

  // Contadores desnormalizados.
  for (const businessId of plan.ratedBusinessIds) await refreshBusinessRating(tx, businessId);
  for (const eventId of plan.ratedEventIds) await refreshEventRating(tx, eventId);
  if (plan.usedInviteIds.length) {
    await tx.invite.updateMany({ where: { id: { in: plan.usedInviteIds }, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }

  await tx.user.delete({ where: { id: userId }, select: { id: true } });
  totals.user = 1;
  return totals;
}

const isWriteConflict = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
/** A transação passou do tempo e o banco a desfez: nada foi apagado. */
const isTimeout = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2028' || error.code === 'P2024');

const MAX_ATTEMPTS = 4;

export type PurgeOptions = {
  userId: string;
  actorUserId: string;
  deleteBusinessIds?: string[];
  batchUserIds?: string[];
  /** Quem recebe os negócios, grupos, eventos, vagas, moradias e contas Ads do usuário. */
  transferToUserId?: string;
  /** O que a prévia listou. A execução recusa apagar algo que não esteja aqui. */
  expected: Partial<Record<string, string[]>>;
  /** O admin marcou "são pagamentos de teste, pode apagar". */
  confirmTestPayments?: boolean;
};

type PurgeRequest = Pick<PurgeOptions, 'userId' | 'actorUserId' | 'deleteBusinessIds' | 'batchUserIds' | 'transferToUserId' | 'expected'>;

/** Coleta o plano e aplica as proteções de quem pode excluir quem e do que a prévia mostrou. */
async function loadAllowedPlan(tx: Db, { userId, actorUserId, deleteBusinessIds, batchUserIds, transferToUserId, expected }: PurgeRequest) {
  const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { role: true } });
  if (actor?.role !== UserRole.ADMIN) throw new Error('ACTOR_NOT_ADMIN');
  const plan = await collectUserPurge(tx, userId, { deleteBusinessIds, batchUserIds, transferToUserId });
  if (!plan) throw new Error('USER_NOT_FOUND');
  // Administrador nunca é excluído: é preciso mudar o papel antes. Também garante que sempre sobra um.
  if (plan.user.role === UserRole.ADMIN) throw new Error('ADMIN_PROTECTED');
  // O conteúdo mudou depois da prévia (alguém saiu de um negócio, entrou conteúdo novo...): não apaga o que o admin não viu.
  const extra = unexpectedInManifest(plan.roots, expected);
  if (extra.length) throw new PurgeBlockedError('PLAN_CHANGED', extra);
  return plan;
}

const TRANSACTION = { maxWait: 10_000, timeout: 40_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

/**
 * Apaga o usuário e tudo que é dele. Tudo ou nada.
 *
 * Antes de apagar: confere o plano com a prévia, recusa se houver pagamento de produção ou de origem não
 * confirmada, e encerra no Stripe os pagamentos em aberto (se algum já foi pago ou não puder ser encerrado,
 * nada é apagado).
 */
export async function purgeUser(options: PurgeOptions) {
  const { userId, actorUserId, confirmTestPayments } = options;
  if (userId === actorUserId) throw new Error('CANNOT_DELETE_SELF');

  try {
    // A conferência com a prévia vem antes de qualquer efeito no Stripe.
    const preflight = await prisma.$transaction((tx) => loadAllowedPlan(tx, options), TRANSACTION);
    const paid = await describePaidPayments(preflight.paidPayments);
    const modes = new Map(paid.map((payment) => [payment.id, payment.mode] as const));
    if (paid.length && !confirmTestPayments) throw new Error('PAID_PAYMENTS_ACK_REQUIRED');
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
          const imageUrls = await collectImageUrls(tx, plan);
          const totals = await applyUserPurge(tx, plan, modes);
          return { totals, imageUrls, preservedBusinesses: plan.preservedBusinesses.length, preservedGroups: plan.preservedGroups.length };
        }, TRANSACTION);

        return {
          totals: outcome.totals,
          preservedBusinesses: outcome.preservedBusinesses,
          preservedGroups: outcome.preservedGroups,
          stripe: { closed },
          images: await purgeCloudinaryImages(outcome.imageUrls),
        };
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

/** Mensagens das recusas, usadas pelas rotas do admin. */
export const PURGE_ERRORS: Record<string, { message: string; status: number }> = {
  USER_NOT_FOUND: { message: 'Usuário não encontrado.', status: 404 },
  CANNOT_DELETE_SELF: { message: 'Você não pode excluir a própria conta de administrador.', status: 400 },
  ACTOR_NOT_ADMIN: { message: 'Apenas administradores podem excluir usuários.', status: 403 },
  ADMIN_PROTECTED: { message: 'Administradores não podem ser excluídos. Mude o papel do usuário antes.', status: 409 },
  INVALID_TRANSFER_TARGET: { message: 'Quem recebe a transferência não pode ser um dos usuários excluídos.', status: 400 },
  TRANSFER_TARGET_NOT_FOUND: { message: 'O usuário escolhido para receber os dados não existe.', status: 400 },
  PAID_PAYMENTS_ACK_REQUIRED: { message: 'Há pagamentos confirmados. Marque que são pagamentos de teste para apagar.', status: 409 },
  PRODUCTION_PAYMENTS_BLOCKED: { message: 'Há pagamentos de produção ou de origem não confirmada. A exclusão total está bloqueada e nada foi apagado.', status: 409 },
  CHECKOUT_ALREADY_PAID: { message: 'Há um pagamento já feito ou em processamento no provedor de pagamentos. Nada foi apagado.', status: 409 },
  CHECKOUT_NOT_CLOSED: { message: 'Não foi possível encerrar um pagamento em aberto no provedor de pagamentos. Nada foi apagado.', status: 409 },
  PAYMENTS_CHANGED: { message: 'Os pagamentos mudaram durante a exclusão. Nada foi apagado. Revise e tente de novo.', status: 409 },
  PLAN_CHANGED: { message: 'O que seria apagado mudou depois da prévia (itens a mais do que você revisou). Nada foi apagado. Feche, abra a exclusão de novo e revise.', status: 409 },
  TRANSACTION_TIMEOUT: { message: 'A exclusão passou do tempo limite e foi desfeita pelo banco: nada foi apagado. Tente de novo; se repetir, exclua menos usuários por vez.', status: 504 },
  OPERATION_TIMEOUT: { message: 'A análise passou do tempo limite. Nada foi apagado. Tente de novo com menos usuários selecionados.', status: 504 },
};
