import 'server-only';

import Ably from 'ably';
import { prisma } from '@/lib/prisma';

let restClient: Ably.Rest | null = null;

const getRestClient = () => {
  const apiKey = process.env.ABLY_API_KEY?.trim();
  if (!apiKey) return null;
  if (!restClient) {
    restClient = new Ably.Rest(apiKey);
  }
  return restClient;
};

export const conversationChannel = (conversationId: string) => `marketplace:conversation:${conversationId}`;

/** Quantas conversas entram na permissão de um token. As demais são pedidas quando a pessoa abre a conversa. */
const MAX_CHANNELS_PER_TOKEN = 50;

/** Conversas em que a pessoa participa (as mais recentes), mais a pedida, se também for dela. */
export async function conversationIdsFor(userId: string, requestedId?: string | null) {
  const mine = { OR: [{ buyerId: userId }, { sellerId: userId }] };
  const recent = await prisma.marketplaceConversation.findMany({ where: mine, orderBy: { updatedAt: 'desc' }, take: MAX_CHANNELS_PER_TOKEN, select: { id: true } });
  const ids = recent.map((item) => item.id);
  if (requestedId && !ids.includes(requestedId)) {
    const own = await prisma.marketplaceConversation.findFirst({ where: { id: requestedId, ...mine }, select: { id: true } });
    if (own) ids.push(own.id);
  }
  return ids;
}

/**
 * Permissão do token: só assinar as conversas da própria pessoa. Sem conversas, um canal reservado a ela,
 * porque o Ably não aceita permissão vazia.
 */
export const buildAblyCapability = (userId: string, conversationIds: string[]): Record<string, string[]> =>
  conversationIds.length
    ? Object.fromEntries(conversationIds.map((id) => [conversationChannel(id), ['subscribe']]))
    : { [`marketplace:user:${userId}`]: ['subscribe'] };

/** Gera o token para o cliente se autenticar no Ably, limitado às conversas da pessoa. */
export const generateAblyClientToken = async (userId: string, options: { conversationId?: string | null; ttlSeconds?: number } = {}): Promise<Ably.TokenDetails | null> => {
  const client = getRestClient();
  if (!client) return null;

  try {
    const capability = buildAblyCapability(userId, await conversationIdsFor(userId, options.conversationId));
    const params: Ably.TokenParams = { clientId: userId, ttl: (options.ttlSeconds ?? 3600) * 1000, capability: capability as Ably.TokenParams['capability'] };
    const details: Ably.TokenDetails = await client.auth.requestToken(params);
    return details;
  } catch (error) {
    console.error('Failed to generate Ably token:', error);
    return null;
  }
};

/** Publica um evento de nova mensagem no canal da conversa. */
export const publishNewMessage = async (
  conversationId: string,
  event: { type: string; data: Record<string, unknown> },
): Promise<boolean> => {
  const client = getRestClient();
  if (!client) return false;

  try {
    const channel = client.channels.get(conversationChannel(conversationId));
    await channel.publish(event.type, event.data);
    return true;
  } catch (error) {
    console.error('Failed to publish message to Ably:', error);
    return false;
  }
};