import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';

const MODES = ['live', 'test', 'unknown'] as const;
type Mode = (typeof MODES)[number];

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  // Evita que uma planilha execute o conteúdo como fórmula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Registro financeiro permanente de pagamentos de anúncios (tabela PaymentRecord).
 *  GET /api/admin/payments?mode=live|test|unknown|all&from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv]
 * Por padrão mostra só produção (dinheiro real).
 */
export async function GET(request: Request) {
  const { response } = await requireAdminSession('ads.payments');
  if (response) return response;

  const params = new URL(request.url).searchParams;
  const modeParam = params.get('mode') ?? 'live';
  const mode = (MODES as readonly string[]).includes(modeParam) ? (modeParam as Mode) : modeParam === 'all' ? null : 'live';
  const from = params.get('from') ? new Date(`${params.get('from')}T00:00:00.000Z`) : null;
  const to = params.get('to') ? new Date(`${params.get('to')}T23:59:59.999Z`) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    return NextResponse.json({ error: 'Datas inválidas.' }, { status: 400 });
  }

  const where = {
    ...(mode ? { mode } : {}),
    ...(from || to ? { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };

  if (params.get('format') === 'csv') {
    const rows = await prisma.paymentRecord.findMany({ where, orderBy: { paidAt: 'desc' }, take: 20_000 });
    const header = ['pago_em', 'modo', 'status', 'valor', 'moeda', 'campanha', 'conta_ads', 'pagador', 'email', 'stripe_sessao', 'stripe_pagamento', 'reembolsado_em'];
    const lines = rows.map((row) => [row.paidAt, row.mode, row.status, (row.amountCents / 100).toFixed(2), row.currency, row.campaignName, row.adAccountName, row.payerName, row.payerEmail, row.providerSessionId, row.providerPaymentId, row.refundedAt].map(csvCell).join(','));
    return new NextResponse([header.join(','), ...lines].join('\n'), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="pagamentos.csv"' },
    });
  }

  const [rows, grouped, total] = await Promise.all([
    prisma.paymentRecord.findMany({ where, orderBy: { paidAt: 'desc' }, take: 200 }),
    prisma.paymentRecord.groupBy({ by: ['status'], where, _sum: { amountCents: true }, _count: { _all: true } }),
    prisma.paymentRecord.count({ where }),
  ]);
  const sum = (status: string) => grouped.find((item) => item.status === status)?._sum.amountCents ?? 0;
  const paid = sum('PAID');
  const refunded = sum('REFUNDED');
  return NextResponse.json({
    mode: mode ?? 'all',
    totals: { count: total, paidCents: paid, refundedCents: refunded, netCents: paid, refundedCount: grouped.find((item) => item.status === 'REFUNDED')?._count._all ?? 0 },
    items: rows,
    truncated: total > rows.length,
  });
}
