import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';

if (!/localhost.*gringoou_test/.test(process.env.DATABASE_URL ?? '')) throw new Error('Os testes só rodam no banco local gringoou_test.');

export { prisma };
export const uid = () => randomUUID().slice(0, 8);

export const makeUser = (extra: Record<string, unknown> = {}) => {
  const id = uid();
  return prisma.user.create({ data: { name: `Pessoa ${id}`, email: `p${id}@example.com`, username: `u${id}`, ...extra } });
};

export const makeAdmin = () => makeUser({ role: 'ADMIN' });

export const makeBusiness = async (createdById: string, extra: Record<string, unknown> = {}) => {
  const id = uid();
  const business = await prisma.business.create({
    data: { name: `Negócio ${id}`, slug: `neg-${id}`, category: 'food', address: 'Rua 1', locationLabel: 'Miami, FL', regionKey: 'miami-fl', createdById, ...extra },
  });
  await prisma.businessMember.create({ data: { businessId: business.id, userId: createdById, role: 'OWNER' } });
  return business;
};

export const makeAdAccount = async (userIds: string[], extra: Record<string, unknown> = {}) => {
  const account = await prisma.adAccount.create({ data: { name: `Conta ${uid()}`, subcategories: [], ...extra } });
  for (const [index, userId] of userIds.entries()) {
    await prisma.adAccountUser.create({ data: { adAccountId: account.id, userId, role: index === 0 ? 'BUSINESS_ADMIN' : 'EDITOR' } });
  }
  return account;
};

export const makeBanner = (adAccountId: string | null, createdById: string | null, extra: Record<string, unknown> = {}) =>
  prisma.banner.create({ data: { name: `Banner ${uid()}`, imageUrl: 'https://example.com/a.png', adAccountId, createdById, ...extra } });

export const makePayment = (bannerId: string, extra: Record<string, unknown> = {}) =>
  prisma.adPayment.create({ data: { bannerId, amountCents: 5000, provider: 'STRIPE', status: 'PAID', paidAt: new Date(), providerSessionId: `cs_test_${uid()}`, ...extra } });

export const makeConversation = (buyerId: string, sellerId: string) =>
  prisma.marketplaceConversation.create({ data: { buyerId, sellerId } });

/** Estado que a prévia mostraria, no formato que a tela devolve na hora de excluir. */
export const manifestOf = async (userIds: string[], deleteBusinessIds: string[] = [], transferToUserId?: string) => {
  const { previewUserPurge } = await import('@/lib/user-purge');
  const preview = await previewUserPurge(userIds, deleteBusinessIds, transferToUserId);
  return preview;
};

/** Limpa tudo entre os testes (o banco de teste é só deste conjunto). */
export const wipeAll = async () => {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!tables.length) return;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((table) => `"${table.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
};
