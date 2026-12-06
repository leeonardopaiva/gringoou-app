import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { prisma } from './support/fixtures.ts';
import { purgeCloudinaryImages } from '@/lib/cloudinary-purge';

describe('Cloudinary: limpeza desativada por padrão', () => {
  after(() => prisma.$disconnect());

  test('sem CLOUDINARY_API_KEY/SECRET nada é consultado nem apagado, e tudo é listado', async () => {
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'democloud';
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('não deveria chamar a rede');
    }) as typeof fetch;
    const originalRaw = prisma.$queryRawUnsafe;
    let queries = 0;
    (prisma as unknown as { $queryRawUnsafe: unknown }).$queryRawUnsafe = async () => {
      queries += 1;
      return [];
    };
    try {
      const urls = [
        'https://res.cloudinary.com/democloud/image/upload/v1/gringoou/a.jpg',
        'https://res.cloudinary.com/democloud/image/upload/v1/gringoou/b.jpg',
        'https://res.cloudinary.com/outracloud/image/upload/v1/x/c.jpg',
      ];
      const result = await purgeCloudinaryImages(urls);
      assert.equal(fetchCalls, 0);
      assert.equal(queries, 0);
      assert.equal(result.deleted, 0);
      assert.deepEqual(result.leftover.sort(), urls.slice(0, 2).sort());
    } finally {
      globalThis.fetch = originalFetch;
      (prisma as unknown as { $queryRawUnsafe: unknown }).$queryRawUnsafe = originalRaw;
    }
  });
});
