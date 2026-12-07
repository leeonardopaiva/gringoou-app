import 'server-only';

import { CommunityPostStatus, Prisma, UserRole } from '@prisma/client';
import { purgeCloudinaryImages } from '@/lib/cloudinary-purge';
import { prisma } from '@/lib/prisma';

/** Moderação de posts e comentários da comunidade e bloqueio de usuários (admin e moderadores). */

export const CONTENT_PAGE_SIZE = 25;
export type ContentKind = 'posts' | 'comments';

export type ContentQuery = {
  kind: ContentKind;
  q?: string;
  author?: string;
  authorId?: string;
  status?: string;
  reportedOnly?: boolean;
  days?: number;
  cursor?: string;
};

const authorSelect = { id: true, name: true, username: true, image: true, role: true, suspendedAt: true } as const;
const clip = (text: string, size = 240) => (text.length > size ? `${text.slice(0, size)}…` : text);

const authorWhere = (query: ContentQuery): Prisma.UserWhereInput | undefined => {
  if (query.authorId) return { id: query.authorId };
  const term = query.author?.trim();
  if (!term) return undefined;
  return { OR: [
    { name: { contains: term, mode: 'insensitive' } },
    { username: { contains: term, mode: 'insensitive' } },
  ] };
};

export async function listContent(query: ContentQuery) {
  const since = query.days && query.days > 0 ? new Date(Date.now() - query.days * 86_400_000) : undefined;
  const text = query.q?.trim();
  const author = authorWhere(query);
  const page = { take: CONTENT_PAGE_SIZE + 1, ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}) };

  if (query.kind === 'posts') {
    const status = ['PUBLISHED', 'PENDING_REVIEW', 'REMOVED'].includes(query.status ?? '') ? (query.status as CommunityPostStatus) : undefined;
    const rows = await prisma.communityPost.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(text ? { content: { contains: text, mode: 'insensitive' } } : {}),
        ...(author ? { author } : {}),
        ...(since ? { createdAt: { gte: since } } : {}),
        ...(query.reportedOnly ? { reports: { some: {} } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...page,
      select: {
        id: true, content: true, imageUrl: true, status: true, createdAt: true, locationLabel: true,
        author: { select: authorSelect },
        businessAuthor: { select: { name: true } },
        group: { select: { name: true } },
        _count: { select: { comments: true, reports: true, reactions: true } },
      },
    });
    return {
      kind: 'posts' as const,
      hasMore: rows.length > CONTENT_PAGE_SIZE,
      items: rows.slice(0, CONTENT_PAGE_SIZE).map((row) => ({
        id: row.id, content: row.content, imageUrl: row.imageUrl, status: row.status, createdAt: row.createdAt.toISOString(),
        locationLabel: row.locationLabel, author: { ...row.author, suspendedAt: row.author.suspendedAt?.toISOString() ?? null },
        asBusiness: row.businessAuthor?.name ?? null, group: row.group?.name ?? null,
        comments: row._count.comments, reports: row._count.reports, reactions: row._count.reactions,
      })),
    };
  }

  const hidden = query.status === 'HIDDEN' ? true : query.status === 'VISIBLE' ? false : undefined;
  const rows = await prisma.postComment.findMany({
    where: {
      ...(hidden === undefined ? {} : { isHidden: hidden }),
      ...(text ? { content: { contains: text, mode: 'insensitive' } } : {}),
      ...(author ? { author } : {}),
      ...(since ? { createdAt: { gte: since } } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...page,
    select: {
      id: true, content: true, isHidden: true, createdAt: true, parentId: true,
      author: { select: authorSelect },
      post: { select: { id: true, content: true } },
    },
  });
  return {
    kind: 'comments' as const,
    hasMore: rows.length > CONTENT_PAGE_SIZE,
    items: rows.slice(0, CONTENT_PAGE_SIZE).map((row) => ({
      id: row.id, content: row.content, isHidden: row.isHidden, createdAt: row.createdAt.toISOString(), isReply: Boolean(row.parentId),
      author: { ...row.author, suspendedAt: row.author.suspendedAt?.toISOString() ?? null },
      post: { id: row.post.id, excerpt: clip(row.post.content, 120) },
    })),
  };
}

export type ContentAction = 'remove' | 'restore' | 'hide' | 'unhide' | 'delete';

/** Aplica a ação em um post ou comentário. "Apagar" (remove/hide) é reversível; "delete" exclui de vez. */
export async function applyContentAction(kind: ContentKind, id: string, action: ContentAction) {
  if (kind === 'posts') {
    if (action === 'delete') {
      const post = await prisma.communityPost.findUnique({ where: { id }, select: { imageUrl: true } });
      if (!post) return { found: false as const };
      await prisma.communityPost.delete({ where: { id } });
      const images = await purgeCloudinaryImages(post.imageUrl ? [post.imageUrl] : []);
      return { found: true as const, images };
    }
    if (action !== 'remove' && action !== 'restore') return { found: false as const };
    if (action === 'remove') {
      const done = await prisma.communityPost.updateMany({ where: { id }, data: { status: CommunityPostStatus.REMOVED } });
      return { found: done.count > 0, status: CommunityPostStatus.REMOVED };
    }
    // Restaurar não pula a revisão: o status anterior não é guardado, então post com link externo (que só
    // é publicado depois de aprovado) volta para a revisão; os demais voltam publicados.
    const post = await prisma.communityPost.findUnique({ where: { id }, select: { externalUrl: true } });
    if (!post) return { found: false as const };
    const status = post.externalUrl ? CommunityPostStatus.PENDING_REVIEW : CommunityPostStatus.PUBLISHED;
    await prisma.communityPost.update({ where: { id }, data: { status } });
    return { found: true as const, status };
  }
  if (action === 'delete') {
    const done = await prisma.postComment.deleteMany({ where: { id } });
    return { found: done.count > 0 };
  }
  if (action !== 'hide' && action !== 'unhide') return { found: false as const };
  const done = await prisma.postComment.updateMany({ where: { id }, data: action === 'hide' ? { isHidden: true, hiddenAt: new Date() } : { isHidden: false, hiddenAt: null } });
  return { found: done.count > 0 };
}

export class SuspensionError extends Error {
  readonly code: 'NOT_FOUND' | 'SELF' | 'PROTECTED';

  constructor(code: 'NOT_FOUND' | 'SELF' | 'PROTECTED') {
    super(code);
    this.code = code;
  }
}

type Actor = { id: string; role: UserRole };

/** Quem pode ser bloqueado: nunca a si mesmo nem administradores; moderadores só por administradores. */
const assertCanSuspend = (actor: Actor, target: { id: string; role: UserRole }) => {
  if (target.id === actor.id) throw new SuspensionError('SELF');
  if (target.role === UserRole.ADMIN) throw new SuspensionError('PROTECTED');
  if (target.role === UserRole.MODERATOR && actor.role !== UserRole.ADMIN) throw new SuspensionError('PROTECTED');
};

export async function suspendUser(actor: Actor, targetId: string, options: { reason?: string; removeContent?: boolean }) {
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
  if (!target) throw new SuspensionError('NOT_FOUND');
  assertCanSuspend(actor, target);
  return prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: targetId }, data: { suspendedAt: new Date(), suspendedReason: options.reason?.trim().slice(0, 300) || null, suspendedById: actor.id } });
    // Encerra sessões guardadas no banco; o JWT já deixa de valer na próxima leitura (lib/auth.ts).
    await tx.session.deleteMany({ where: { userId: targetId } });
    let posts = 0;
    let comments = 0;
    if (options.removeContent) {
      posts = (await tx.communityPost.updateMany({ where: { authorId: targetId, status: { not: CommunityPostStatus.REMOVED } }, data: { status: CommunityPostStatus.REMOVED } })).count;
      comments = (await tx.postComment.updateMany({ where: { authorId: targetId, isHidden: false }, data: { isHidden: true, hiddenAt: new Date() } })).count;
    }
    return { posts, comments };
  });
}

export async function unsuspendUser(actor: Actor, targetId: string) {
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
  if (!target) throw new SuspensionError('NOT_FOUND');
  assertCanSuspend(actor, target);
  await prisma.user.update({ where: { id: targetId }, data: { suspendedAt: null, suspendedReason: null, suspendedById: null } });
}
