import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';
const PAGE_SIZE = 30;

/** Histórico administrativo (só leitura: não existe rota para alterar ou apagar). */
export async function GET(request: Request) {
  const { response } = await requireRootSession();
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const page = Math.min(Math.max(Number(params.get('page')) || 1, 1), 1000);
  const action = params.get('action')?.trim().slice(0, 60);
  const target = params.get('target')?.trim().slice(0, 60);
  const where = {
    ...(action ? { action: { startsWith: action } } : {}),
    ...(target ? { targetIds: { has: target } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.adminAuditLog.count({ where }),
  ]);
  const ids = [...new Set(rows.map((row) => row.actorId))];
  const names = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]));

  return NextResponse.json(
    { total, page, pageSize: PAGE_SIZE, entries: rows.map(({ actorId, createdAt, ...row }) => ({ ...row, at: createdAt.toISOString(), actor: names.get(actorId) ?? actorId })) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
