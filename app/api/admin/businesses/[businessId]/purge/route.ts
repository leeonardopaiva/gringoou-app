import { logAdminAction } from '@/lib/admin-audit';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { purgeErrorResponse } from '@/lib/admin-purge-request';
import { BUSINESS_MANIFEST_KEYS, BUSINESS_PURGE_ERRORS, previewBusinessPurge, purgeBusiness } from '@/lib/business-purge';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/require-admin';

export const runtime = 'nodejs';
export const maxDuration = 60;

type RouteContext = { params: Promise<{ businessId: string }> };

const deleteSchema = z.object({
  /** O endereço (slug) do negócio, digitado pelo admin. */
  confirmation: z.string().trim().min(1),
  confirmTestPayments: z.boolean().default(false),
  /** Lista do que a prévia mostrou. A exclusão recusa mexer em algo que não esteja nela. */
  expected: z.object(
    Object.fromEntries(BUSINESS_MANIFEST_KEYS.map((key) => [key, z.array(z.string().cuid()).max(5000)])) as Record<(typeof BUSINESS_MANIFEST_KEYS)[number], z.ZodArray<z.ZodString>>,
  ),
});

export async function GET(_request: Request, context: RouteContext) {
  const { response } = await requireAdminSession('businesses.manage');
  if (response) return response;
  const { businessId } = await context.params;
  const preview = await previewBusinessPurge(businessId);
  if (!preview) return NextResponse.json({ error: BUSINESS_PURGE_ERRORS.BUSINESS_NOT_FOUND.message }, { status: 404 });
  return NextResponse.json({ preview, confirmationValue: preview.business.slug });
}

export async function DELETE(request: Request, context: RouteContext) {
  const { session, response } = await requireAdminSession('businesses.manage');
  if (response) return response;
  const { businessId } = await context.params;

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Revise a confirmação e a prévia.' }, { status: 400 });

  const current = await prisma.business.findUnique({ where: { id: businessId }, select: { slug: true } });
  if (!current) return NextResponse.json({ error: BUSINESS_PURGE_ERRORS.BUSINESS_NOT_FOUND.message }, { status: 404 });
  if (parsed.data.confirmation !== current.slug) {
    return NextResponse.json({ error: 'A confirmação digitada não corresponde ao negócio.' }, { status: 400 });
  }

  try {
    const deletion = await purgeBusiness({ businessId, actorUserId: session.user.id, expected: parsed.data.expected, confirmTestPayments: parsed.data.confirmTestPayments });
    // Sem dados pessoais: só identificadores e totais.
    console.info('Admin business purge completed', {
      actorUserId: session.user.id,
      businessId,
      totals: JSON.stringify(deletion.totals),
      stripeClosed: deletion.stripe.closed,
      imagesDeleted: deletion.images.deleted,
      imagesLeft: deletion.images.leftover.length,
    });
    logAdminAction({ actor: { id: session.user.id, role: session.user.role }, action: 'business.purge', targetType: 'business', targetIds: [businessId] });
    return NextResponse.json({ success: true, deletion });
  } catch (error) {
    const mapped = purgeErrorResponse(error, BUSINESS_PURGE_ERRORS);
    if (mapped) return mapped;
    throw error;
  }
}
