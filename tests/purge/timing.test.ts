import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { Prisma } from '@prisma/client';
import { makeAdmin, makeBanner, makeBusiness, makeAdAccount, makeConversation, makeUser, prisma, wipeAll } from './support/fixtures.ts';
import { PURGE_ERRORS, previewUserPurge, purgeUser } from '@/lib/user-purge';
import { purgeErrorResponse } from '@/lib/admin-purge-request';

/** Cliente que conta as consultas e simula a latência de rede do banco em produção. */
const withLatency = (latencyMs: number) => {
  const stats = { queries: 0 };
  const client = prisma.$extends({
    query: {
      $allOperations: async ({ args, query }) => {
        stats.queries += 1;
        if (latencyMs) await new Promise((resolve) => setTimeout(resolve, latencyMs));
        return query(args);
      },
    },
  });
  return { client, stats };
};

const seedUsers = async (count: number) => {
  const users: Array<{ id: string }> = [];
  for (let index = 0; index < count; index += 1) {
    const user = await makeUser();
    const other = await makeUser();
    const business = await makeBusiness(user.id);
    const account = await makeAdAccount([user.id], { businessId: business.id });
    await makeBanner(account.id, user.id);
    await makeConversation(user.id, other.id);
    users.push(user);
  }
  return users;
};

describe('8. prévia em massa e tempo', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('mede as consultas da prévia e confere que cabe no tempo com latência de rede de 20 ms', async () => {
    const users = await seedUsers(25);
    const { client, stats } = withLatency(20);
    const startedAt = Date.now();
    const preview = await previewUserPurge(users.map((user) => user.id), [], undefined, client as never);
    const elapsed = Date.now() - startedAt;
    console.log(`  [medição] 25 usuários: ${stats.queries} consultas, ${elapsed} ms com 20 ms de latência por consulta (${(stats.queries / 25).toFixed(1)} por usuário)`);
    assert.equal(preview.users.length, 25);
    assert.ok(elapsed < 15_000, `a prévia de 25 usuários levou ${elapsed} ms`);
  });

  test('prévia que passa do tempo recusa com mensagem clara, sem apagar nada', async () => {
    const users = await seedUsers(6);
    const { client } = withLatency(20);
    await assert.rejects(previewUserPurge(users.map((user) => user.id), [], undefined, client as never, 100), (error: Error) => error.message === 'OPERATION_TIMEOUT');
    assert.equal(await prisma.user.count({ where: { id: { in: users.map((user) => user.id) } } }), 6);
    const response = purgeErrorResponse(new Error('OPERATION_TIMEOUT'));
    assert.equal(response?.status, 504);
    assert.match((await response!.json()).error, /tempo limite/);
  });

  test('transação que estoura o tempo vira TRANSACTION_TIMEOUT, e a mensagem diz que nada foi apagado', async () => {
    const admin = await makeAdmin();
    const user = await makeUser();
    const original = prisma.$transaction;
    (prisma as unknown as { $transaction: unknown }).$transaction = async () => {
      throw new Prisma.PrismaClientKnownRequestError('Transaction already closed: timeout', { code: 'P2028', clientVersion: 'test' });
    };
    try {
      await assert.rejects(
        purgeUser({ userId: user.id, actorUserId: admin.id, expected: {} }),
        (error: Error) => error.message === 'TRANSACTION_TIMEOUT',
      );
    } finally {
      (prisma as unknown as { $transaction: unknown }).$transaction = original;
    }
    assert.match(PURGE_ERRORS.TRANSACTION_TIMEOUT.message, /nada foi apagado/);
    assert.equal(PURGE_ERRORS.TRANSACTION_TIMEOUT.status, 504);
    assert.ok(await prisma.user.findUnique({ where: { id: user.id } }));
  });
});
