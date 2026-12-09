import 'server-only';

import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  FORM_KEY_LABEL,
  NOTIFY_STATUSES,
  SUBMISSION_NOTE_MAX,
  SUBMISSION_STATUSES,
  isFormKey,
  type NotifyStatus,
  type SubmissionStatus,
} from '@/lib/form-submission-shared';

/** Leitura e tratamento das submissões no painel. Nada aqui apaga linhas: só muda status e nota. */

export type SubmissionFilters = {
  formKey?: string | null;
  source?: string | null;
  status?: string | null;
  /** true = só as que falharam no aviso por e-mail. */
  notifyFailed?: boolean;
  from?: string | null;
  to?: string | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
};

const parseDay = (value: string | null | undefined, endOfDay: boolean) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const buildWhere = (filters: SubmissionFilters): Prisma.FormSubmissionWhereInput => {
  const from = parseDay(filters.from, false);
  const to = parseDay(filters.to, true);
  const status = SUBMISSION_STATUSES.find((item) => item === filters.status);
  const search = filters.search?.trim().slice(0, 100);
  return {
    ...(isFormKey(filters.formKey) ? { formKey: filters.formKey } : {}),
    ...(filters.source ? { source: filters.source === '__none__' ? null : filters.source } : {}),
    ...(status ? { status } : {}),
    ...(filters.notifyFailed ? { notifyStatus: 'FAILED' as const } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(search ? { email: { contains: search.toLowerCase(), mode: 'insensitive' as const } } : {}),
  };
};

const listSelect = {
  id: true,
  formKey: true,
  source: true,
  email: true,
  status: true,
  notifyStatus: true,
  createdAt: true,
  payload: true,
} satisfies Prisma.FormSubmissionSelect;

const textOf = (payload: unknown, key: string) => {
  const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>)[key] : null;
  return typeof value === 'string' ? value : null;
};

export async function listSubmissions(filters: SubmissionFilters) {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildWhere(filters);

  const [rows, total, newCount, failedCount] = await Promise.all([
    prisma.formSubmission.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, select: listSelect }),
    prisma.formSubmission.count({ where }),
    prisma.formSubmission.count({ where: { status: 'NEW' } }),
    prisma.formSubmission.count({ where: { notifyStatus: 'FAILED' } }),
  ]);

  return {
    submissions: rows.map(({ payload, ...row }) => ({
      ...row,
      name: textOf(payload, 'name'),
      preview: (textOf(payload, 'message') ?? '').slice(0, 140),
    })),
    total,
    page,
    pageSize,
    newCount,
    failedCount,
  };
}

/** Contador das NOVAS para o menu do painel. */
export const countNewSubmissions = () => prisma.formSubmission.count({ where: { status: 'NEW' } });

export async function getSubmission(id: string) {
  const row = await prisma.formSubmission.findUnique({
    where: { id },
    select: {
      id: true,
      formKey: true,
      source: true,
      email: true,
      payload: true,
      locale: true,
      consentText: true,
      consentVersion: true,
      consentAt: true,
      userAgent: true,
      referrer: true,
      utm: true,
      status: true,
      notifyStatus: true,
      notifyError: true,
      notifiedAt: true,
      handledById: true,
      handledAt: true,
      note: true,
      waitlistEntryId: true,
      createdAt: true,
    },
  });
  if (!row) return null;
  const handler = row.handledById
    ? await prisma.user.findUnique({ where: { id: row.handledById }, select: { name: true, email: true } })
    : null;
  return { ...row, handledByName: handler?.name ?? handler?.email ?? null };
}

export type SubmissionUpdate = { status?: SubmissionStatus; note?: string };

/** Muda status e/ou nota. Quem tratou e quando ficam registrados; voltar para NOVA limpa isso. */
export async function updateSubmission(id: string, actorId: string, update: SubmissionUpdate) {
  const data: Prisma.FormSubmissionUpdateInput = {};
  if (update.status) {
    data.status = update.status;
    if (update.status === 'NEW') {
      data.handledById = null;
      data.handledAt = null;
    } else {
      data.handledById = actorId;
      data.handledAt = new Date();
    }
  }
  if (typeof update.note === 'string') data.note = update.note.trim().slice(0, SUBMISSION_NOTE_MAX) || null;
  if (Object.keys(data).length === 0) return false;
  const result = await prisma.formSubmission.updateMany({ where: { id }, data: data as Prisma.FormSubmissionUpdateManyMutationInput });
  return result.count > 0;
}

const CSV_SEPARATOR = ';';

// Células que começam com estes caracteres viram fórmulas no Excel/Sheets; o apóstrofo impede.
export const csvCell = (value: string | number | null | undefined) => {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const EXPORT_LIMIT = 5000;

export async function exportSubmissionsCsv(filters: SubmissionFilters) {
  const rows = await prisma.formSubmission.findMany({
    where: buildWhere(filters),
    orderBy: { createdAt: 'desc' },
    take: EXPORT_LIMIT,
    select: { id: true, formKey: true, source: true, email: true, status: true, notifyStatus: true, createdAt: true, payload: true, note: true },
  });
  const header = ['Data', 'Formulário', 'Origem', 'Status', 'Aviso por e-mail', 'Nome', 'E-mail', 'País', 'Mensagem', 'Nota interna'];
  const lines = rows.map((row) => [
    row.createdAt.toISOString(),
    isFormKey(row.formKey) ? FORM_KEY_LABEL[row.formKey] : row.formKey,
    row.source,
    row.status,
    row.notifyStatus,
    textOf(row.payload, 'name'),
    row.email,
    textOf(row.payload, 'country'),
    textOf(row.payload, 'message'),
    row.note,
  ]);
  return {
    total: rows.length,
    // BOM para o Excel abrir em UTF-8 e ponto e vírgula, o separador padrão no Brasil.
    csv: `﻿${[header, ...lines].map((line) => line.map(csvCell).join(CSV_SEPARATOR)).join('\r\n')}\r\n`,
  };
}

export const isNotifyStatus = (value: unknown): value is NotifyStatus =>
  typeof value === 'string' && (NOTIFY_STATUSES as readonly string[]).includes(value);
