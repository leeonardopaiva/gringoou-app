import { NextResponse } from 'next/server';
import { buildPublisher } from '@/lib/publisher';
import { getServerAuthSession } from '@/lib/auth';
import { sessionEnded } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { isOutsideViewerRegion } from '@/lib/region-scope';
import { jobSchema } from '@/lib/validators';
import { getMockJobDetail, USE_MOCKS } from '@/lib/server/mocks';

type RouteContext = { params: Promise<{ jobId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { jobId } = await context.params;

  if (USE_MOCKS) {
    return NextResponse.json(getMockJobDetail(jobId));
  }

  const session = await getServerAuthSession();
  if (!session?.user?.id) return sessionEnded();
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      createdBy: { select: { id: true, name: true, username: true, image: true } },
      business: { select: { id: true, slug: true, name: true, imageUrl: true } },
    },
  });
  // Regional isolation: opening another region's job by id is treated as not found.
  if (job && isOutsideViewerRegion(session, { regionKey: job.regionKey, ownerId: job.createdById })) {
    return NextResponse.json({ error: 'Vaga não encontrada.' }, { status: 404 });
  }
  return job
    ? NextResponse.json({ job: { ...job, publisher: buildPublisher(job.createdBy, job.business, job.company), canEdit: session?.user?.id === job.createdById || session?.user?.role === 'ADMIN' } })
    : NextResponse.json({ error: 'Vaga não encontrada.' }, { status: 404 });
}

export async function PUT(request: Request, context: RouteContext) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  const { jobId } = await context.params;
  const current = await prisma.job.findUnique({ where: { id: jobId }, select: { createdById: true } });
  if (!current) return NextResponse.json({ error: 'Vaga não encontrada.' }, { status: 404 });
  if (current.createdById !== session.user.id && session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Você não tem permissão para fazer isso.' }, { status: 403 });
  }
  const parsed = jobSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' }, { status: 400 });
  const business = parsed.data.businessId
    ? await prisma.business.findFirst({ where: { id: parsed.data.businessId, OR: [{ createdById: session.user.id }, { members: { some: { userId: session.user.id } } }] }, select: { id: true, name: true } })
    : null;
  if (parsed.data.businessId && !business) return NextResponse.json({ error: 'Selecione um negócio que você administra.' }, { status: 403 });
  return NextResponse.json({ job: await prisma.job.update({ where: { id: jobId }, data: { ...parsed.data, company: business?.name ?? parsed.data.company, businessId: business?.id } }) });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  const { jobId } = await context.params;
  const current = await prisma.job.findUnique({ where: { id: jobId }, select: { createdById: true } });
  if (!current) return NextResponse.json({ error: 'Vaga não encontrada.' }, { status: 404 });
  if (current.createdById !== session.user.id && session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Você não tem permissão para fazer isso.' }, { status: 403 });
  }
  await prisma.job.delete({ where: { id: jobId } });
  return NextResponse.json({ success: true });
}
