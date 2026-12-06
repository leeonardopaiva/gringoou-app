import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { makeConversation, makeUser, prisma, wipeAll } from './support/fixtures.ts';
import { buildAblyCapability, conversationChannel, conversationIdsFor, generateAblyClientToken } from '@/lib/ably';

describe('7. token do Ably limitado às conversas da pessoa', () => {
  beforeEach(wipeAll);
  after(async () => {
    await wipeAll();
    await prisma.$disconnect();
  });

  test('a permissão lista só as conversas em que a pessoa participa, só para assinar, sem curinga', async () => {
    const me = await makeUser();
    const friend = await makeUser();
    const stranger = await makeUser();
    const other = await makeUser();
    const mine = await makeConversation(me.id, friend.id);
    const alsoMine = await makeConversation(friend.id, me.id);
    const notMine = await makeConversation(stranger.id, other.id);

    const ids = await conversationIdsFor(me.id);
    assert.deepEqual(ids.sort(), [mine.id, alsoMine.id].sort());
    const capability = buildAblyCapability(me.id, ids);
    assert.deepEqual(Object.keys(capability).sort(), [conversationChannel(mine.id), conversationChannel(alsoMine.id)].sort());
    assert.ok(Object.values(capability).every((operations) => operations.length === 1 && operations[0] === 'subscribe'));
    assert.ok(!Object.keys(capability).some((channel) => channel.includes('*')), 'não pode ter curinga');
    assert.ok(!(conversationChannel(notMine.id) in capability));
  });

  test('conversa pedida só entra se for da pessoa', async () => {
    const me = await makeUser();
    const friend = await makeUser();
    const stranger = await makeUser();
    const other = await makeUser();
    const notMine = await makeConversation(stranger.id, other.id);
    const mine = await makeConversation(me.id, friend.id);
    assert.ok(!(await conversationIdsFor(me.id, notMine.id)).includes(notMine.id));
    assert.ok((await conversationIdsFor(me.id, mine.id)).includes(mine.id));
  });

  test('sem conversas, a permissão é um canal reservado à própria pessoa (nunca o curinga)', async () => {
    const me = await makeUser();
    const capability = buildAblyCapability(me.id, await conversationIdsFor(me.id));
    assert.deepEqual(Object.keys(capability), [`marketplace:user:${me.id}`]);
  });

  test('no máximo 50 conversas por token; sem ABLY_API_KEY não gera token', async () => {
    const me = await makeUser();
    const friend = await makeUser();
    for (let index = 0; index < 55; index += 1) await makeConversation(me.id, (await makeUser()).id);
    await makeConversation(me.id, friend.id);
    assert.equal((await conversationIdsFor(me.id)).length, 50);
    delete process.env.ABLY_API_KEY;
    assert.equal(await generateAblyClientToken(me.id), null);
  });
});
