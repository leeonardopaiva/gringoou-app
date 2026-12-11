import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { commentSchema } from '@/lib/validators';
import { getGroupPostPermissions } from '@/lib/server/group-permissions';
import { addMockPostComment, USE_MOCKS } from '@/lib/server/mocks';
import { permissionBlock } from '@/lib/authz/guard';

type RouteContext = {
  params: Promise<{
    postId: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const session = await getServerAuthSession();

  if (!session?.user?.id || !session.user.onboardingCompleted) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }
  const forbidden = await permissionBlock(session.user, 'comments.create');
  if (forbidden) return forbidden;

  const rateLimit = await consumeRateLimit({
    scope: 'community:comment',
    key: getRateLimitKey(request, session.user.id),
    max: 20,
    windowMs: 5 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Comentários demais em pouco tempo. Aguarde alguns minutos.' },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  const { postId } = await context.params;

  const body = await request.json();
  const parsed = commentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid comment' },
      { status: 400 },
    );
  }

  const parentId = typeof body.parentId === 'string' ? body.parentId : null;

  if (USE_MOCKS) {
    const comment = addMockPostComment(postId, parsed.data.content, parentId, {
      id: session.user.id,
      name: session.user.name || 'Usuário da comunidade',
      username: session.user.username,
      image: session.user.image,
    });
    if (!comment) return NextResponse.json({ error: 'Publicação não encontrada.' }, { status: 404 });
    return NextResponse.json({ comment });
  }

  const permissions = await getGroupPostPermissions(postId, session.user.id, session.user.role === 'ADMIN');
  if (!permissions) return NextResponse.json({ error: 'Publicação não encontrada.' }, { status: 404 });
  if (!permissions.canInteract) return NextResponse.json({ error: 'Apenas membros aprovados podem comentar.' }, { status: 403 });
  if (parentId && !await prisma.postComment.findFirst({ where: { id: parentId, postId, parentId: null }, select: { id: true } })) {
    return NextResponse.json({ error: 'Comentário pai inválido.' }, { status: 400 });
  }
  const comment = await prisma.postComment.create({
    data: {
      postId,
      authorId: session.user.id,
      content: parsed.data.content,
      parentId,
    },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          username: true,
          image: true,
        },
      },
    },
  });

  return NextResponse.json({
    comment: {
      ...comment,
      canEdit: true,
      canDelete: true,
    },
  });
}
