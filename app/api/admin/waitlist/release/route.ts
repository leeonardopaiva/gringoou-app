import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { breakerBlock } from '@/lib/breakers';
import { isDevAuthEnabled } from '@/lib/dev-magic-links';
import { isEmailServerConfigured } from '@/lib/email-auth';
import { consumeRateLimit } from '@/lib/rate-limit';
import { getEmailModel } from '@/lib/email-model';
import { releaseTemplateHash } from '@/lib/release-email';
import { checkReleaseProof, getReleaseProofSecret } from '@/lib/release-proof';
import { requireAdminSession } from '@/lib/require-admin';
import { RELEASE_MAX_PER_CALL, releaseWaitlistAccess } from '@/lib/waitlist-release';

export const runtime = 'nodejs';
export const maxDuration = 60;

const releaseSchema = z.object({
  limit: z.coerce.number().int().min(1).max(RELEASE_MAX_PER_CALL).default(RELEASE_MAX_PER_CALL),
  country: z.string().trim().max(60).optional().nullable(),
  entryIds: z.array(z.string().trim().min(1)).max(RELEASE_MAX_PER_CALL).optional(),
  dryRun: z.boolean().optional(),
  /** Comprovante do teste do e-mail (POST /api/admin/waitlist/release/test): obrigatório em qualquer envio real. */
  proof: z.string().max(1000).optional(),
  /** Só com dryRun: quantos destinatários mascarados devolver para conferência (até 20). */
  preview: z.coerce.number().int().min(0).max(20).optional(),
});

/**
 * Libera o acesso de quem está na lista de espera e envia o e-mail com o convite.
 * Cada chamada processa no máximo RELEASE_MAX_PER_CALL pessoas; o painel repete até acabar o lote.
 */
export async function POST(request: Request) {
  const { session, response } = await requireAdminSession('invites.manage');
  if (response || !session) return response;

  const parsed = releaseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  }
  const input = parsed.data;

  if (!input.dryRun) {
    // Disjuntor "Acesso liberado": pausado, nada é reservado nem enviado (leitura direta; falha de leitura = pausado).
    const paused = await breakerBlock('email.access-granted', { fresh: true, status: 409 });
    if (paused) return paused;

    // Trava no servidor: sem um teste real e recente do e-mail atual, nada é enviado (tela, reenvio ou chamada direta).
    const proof = checkReleaseProof({ proof: input.proof, secret: getReleaseProofSecret(), adminId: session.user.id, templateHash: releaseTemplateHash(await getEmailModel()) });
    if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status });

    if (!isEmailServerConfigured && !isDevAuthEnabled) {
      return NextResponse.json({ error: 'O envio de e-mail não está configurado neste ambiente.' }, { status: 503 });
    }

    // Each call can send dozens of e-mails: caps abuse of a compromised admin session.
    const limit = await consumeRateLimit({
      scope: 'admin:waitlist-release',
      key: `admin:${session.user.id}`,
      max: 200,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Muitos envios em pouco tempo. Aguarde alguns minutos.' }, { status: 429 });
    }
  }

  const result = await releaseWaitlistAccess({
    adminId: session.user.id,
    limit: input.limit,
    country: input.country,
    entryIds: input.entryIds,
    dryRun: input.dryRun,
    previewCount: input.preview,
  });

  if (!input.dryRun) {
    // Auditoria sem dados pessoais: quem, quando (o log já tem a hora), país, quantidade pedida e resultado.
    logAdminAction({
      actor: { id: session.user.id, role: session.user.role },
      action: input.entryIds?.length ? 'waitlist.resend' : 'waitlist.release',
      targetType: 'waitlist',
      meta: { country: input.country ?? 'todos', requested: input.entryIds?.length ?? input.limit, sent: result.sent, failed: result.failed, skipped: result.skipped },
    });
  }

  return NextResponse.json(result);
}
