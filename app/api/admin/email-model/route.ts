import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { EMAIL_MODEL_KEYS, EMAIL_MODELS, isEmailModel } from '@/lib/email-layout';
import { getEmailModel, setEmailModel } from '@/lib/email-model';
import { findEmailTemplate } from '@/lib/email-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { requireRootSession } from '@/lib/root-admin';
import { crossOriginBlock } from '@/lib/same-origin';

export const runtime = 'nodejs';

/** Modelo em uso e as opções, cada uma com a prévia do e-mail de "acesso liberado". Só Super Administrador. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;
  const sample = findEmailTemplate('access-granted');
  return NextResponse.json(
    {
      model: await getEmailModel(),
      models: EMAIL_MODEL_KEYS.map((key) => ({ key, label: EMAIL_MODELS[key].label, description: EMAIL_MODELS[key].description, html: sample?.render(key).html ?? '' })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const bodySchema = z.object({ model: z.string().max(40) });

/** Define o modelo padrão. Vale para todos os e-mails, em até 30 segundos em todas as instâncias. */
export async function PUT(request: Request) {
  const { session, response } = await requireRootSession();
  if (response || !session) return response;
  const foreign = crossOriginBlock(request);
  if (foreign) return foreign;

  const limit = await consumeRateLimit({ scope: 'admin:email-model', key: session.user.id, max: 30, windowMs: 60 * 60 * 1000 });
  if (!limit.allowed) return NextResponse.json({ error: 'Muitas alterações seguidas. Aguarde alguns minutos.' }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isEmailModel(parsed.data.model)) return NextResponse.json({ error: 'Modelo inválido.' }, { status: 400 });

  const from = await getEmailModel();
  if (from === parsed.data.model) return NextResponse.json({ ok: true, model: from });
  try {
    await setEmailModel(parsed.data.model, session.user.id);
  } catch (error) {
    console.error('[admin/email-model] falha ao salvar', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Não foi possível salvar agora. Tente novamente.' }, { status: 503 });
  }
  await logAdminAction({ actor: { id: session.user.id, role: 'ADMIN' }, action: 'emails.model_change', targetType: 'email_model', meta: { from, to: parsed.data.model } });
  return NextResponse.json({ ok: true, model: parsed.data.model });
}
