import { FeedbackPriority, Prisma, SuggestionCategory, SuggestionStatus } from '@prisma/client';
import { NextResponse } from 'next/server';
import { FEEDBACK_MODULES } from '@/lib/feedback';
import { prisma } from '@/lib/prisma';
import { requireRootSession } from '@/lib/root-admin';

export const runtime = 'nodejs';
const PAGE_SIZE = 20;
const oneOf = <T extends string>(value: string | null, allowed: Record<string, T>) => (value && Object.values(allowed).includes(value as T) ? (value as T) : undefined);
const fingerprint = (message: string) => message.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 160);

/** Relatos e sugestões de produto (denúncias de conteúdo continuam na Moderação). */
export async function GET(request: Request) {
  const { response } = await requireRootSession();
  if (response) return response;
  const params = new URL(request.url).searchParams;
  const page = Math.min(Math.max(Number(params.get('page')) || 1, 1), 1000);
  const q = params.get('q')?.trim().slice(0, 100);
  const module = params.get('module');
  const where: Prisma.SuggestionWhereInput = {
    category: oneOf(params.get('category'), SuggestionCategory),
    status: oneOf(params.get('status'), SuggestionStatus),
    priority: oneOf(params.get('priority'), FeedbackPriority),
    module: module && module in FEEDBACK_MODULES ? module : undefined,
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { message: { contains: q, mode: 'insensitive' } }, { internalNotes: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const sort = params.get('sort');
  const orderBy: Prisma.SuggestionOrderByWithRelationInput[] =
    sort === 'priority' ? [{ priority: 'desc' }, { createdAt: 'desc' }] : sort === 'oldest' ? [{ createdAt: 'asc' }] : [{ createdAt: 'desc' }];

  const [rows, total, byStatus, assignees] = await Promise.all([
    prisma.suggestion.findMany({ where, orderBy, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { user: { select: { id: true, name: true, username: true, role: true } } } }),
    prisma.suggestion.count({ where }),
    prisma.suggestion.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.user.findMany({ where: { role: 'ADMIN' }, orderBy: { name: 'asc' }, take: 50, select: { id: true, name: true } }),
  ]);

  // Possíveis duplicados: mesmo texto (sem acentos e pontuação) entre os relatos recentes. Só sugere.
  const recent = await prisma.suggestion.findMany({ orderBy: { createdAt: 'desc' }, take: 500, select: { id: true, message: true } });
  const groups = new Map<string, string[]>();
  for (const item of recent) {
    const key = fingerprint(item.message);
    groups.set(key, [...(groups.get(key) ?? []), item.id]);
  }

  return NextResponse.json(
    {
      total,
      page,
      pageSize: PAGE_SIZE,
      counts: Object.fromEntries(byStatus.map((item) => [item.status, item._count._all])),
      assignees,
      items: rows.map((row) => ({ ...row, similarIds: (groups.get(fingerprint(row.message)) ?? []).filter((id) => id !== row.id).slice(0, 5) })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
