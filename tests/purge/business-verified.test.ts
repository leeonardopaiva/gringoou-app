import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeBusiness, makeUser, prisma, wipeAll } from './support/fixtures.ts';
import { getBusinessesPage } from '@/lib/server/businesses';

describe('listagem de negócios: selo "Empresa verificada" (banco local)', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('devolve só isVerified (booleano), nunca a data; true somente com ownershipVerifiedAt preenchido', async () => {
    const owner = await makeUser();
    const verified = await makeBusiness(owner.id, { status: 'PUBLISHED', ownershipVerifiedAt: new Date('2026-01-01T00:00:00Z') });
    const plain = await makeBusiness(owner.id, { status: 'PUBLISHED' });

    const page = await getBusinessesPage({ session: null, regionKey: 'miami-fl' });
    const byId = new Map(page.businesses.map((business) => [business.id, business]));

    assert.equal(byId.get(verified.id)?.isVerified, true);
    assert.equal(byId.get(plain.id)?.isVerified, false);
    for (const business of page.businesses) {
      assert.equal(typeof business.isVerified, 'boolean');
      assert.equal('ownershipVerifiedAt' in business, false);
      assert.equal(JSON.stringify(business).includes('2026-01-01'), false);
    }
  });

  test('negócio criado sem a aprovação da equipe (ex.: importado) não sai verificado', async () => {
    const owner = await makeUser();
    const imported = await makeBusiness(owner.id, { status: 'PUBLISHED' });
    const page = await getBusinessesPage({ session: null, regionKey: 'miami-fl' });
    assert.equal(page.businesses.find((business) => business.id === imported.id)?.isVerified, false);
  });
});
