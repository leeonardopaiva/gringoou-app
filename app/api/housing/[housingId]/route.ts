import { NextResponse } from 'next/server';
import { buildPublisher } from '@/lib/publisher';
import { getServerAuthSession } from '@/lib/auth';
import { sessionEnded } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { isOutsideViewerRegion } from '@/lib/region-scope';
import { housingSchema } from '@/lib/validators';
import { getMockHousingDetail, USE_MOCKS } from '@/lib/server/mocks';

type RouteContext = { params: Promise<{ housingId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { housingId } = await context.params;

  if (USE_MOCKS) {
    return NextResponse.json(getMockHousingDetail(housingId));
  }

  const session = await getServerAuthSession();
  if (!session?.user?.id) return sessionEnded();
  const housing = await prisma.housing.findUnique({
    where: { id: housingId },
    include: { createdBy: { select: { id: true, name: true, username: true, image: true } } },
  });
  // Regional isolation: opening another region's listing by id is treated as not found.
  if (housing && isOutsideViewerRegion(session, { regionKey: housing.regionKey, ownerId: housing.createdById })) {
    return NextResponse.json({ error: 'Moradia não encontrada.' }, { status: 404 });
  }
  return housing ? NextResponse.json({ housing: { ...housing, publisher: buildPublisher(housing.createdBy, null, 'Membro da comunidade'), canEdit: session?.user?.id === housing.createdById || session?.user?.role === 'ADMIN' } }) : NextResponse.json({ error: 'Moradia não encontrada.' }, { status: 404 });
}

export async function PUT(request: Request, context: RouteContext) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  const { housingId } = await context.params;
  const current = await prisma.housing.findUnique({ where: { id: housingId }, select: { createdById: true } });
  if (!current) return NextResponse.json({ error: 'Moradia não encontrada.' }, { status: 404 });
  if (current.createdById !== session.user.id && session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Você não tem permissão para fazer isso.' }, { status: 403 });
  }
  const parsed = housingSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  return NextResponse.json({ housing: await prisma.housing.update({ where: { id: housingId }, data: parsed.data }) });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  const { housingId } = await context.params;
  const current = await prisma.housing.findUnique({ where: { id: housingId }, select: { createdById: true } });
  if (!current) return NextResponse.json({ error: 'Moradia não encontrada.' }, { status: 404 });
  if (current.createdById !== session.user.id && session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Você não tem permissão para fazer isso.' }, { status: 403 });
  }
  await prisma.housing.delete({ where: { id: housingId } });
  return NextResponse.json({ success: true });
}
