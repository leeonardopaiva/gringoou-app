import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '@/lib/admin-audit';
import { isVaultAvailable } from '@/lib/integrations-vault/crypto';
import { getManagedProvider, MANAGED_PROVIDERS } from '@/lib/integrations-vault/providers';
import { applyVaultAction, describeIntegration, readCandidate, recordTest, resolveIntegration, saveCandidate, VAULT_ACTIONS } from '@/lib/integrations-vault/store';
import { testProvider } from '@/lib/integrations-vault/test';
import { consumeRateLimit } from '@/lib/rate-limit';
import { requireRootSession } from '@/lib/root-admin';
import { crossOriginBlock } from '@/lib/same-origin';

export const runtime = 'nodejs';

/** Credenciais geridas pelo painel: o estado, sempre com os segredos mascarados. */
export async function GET() {
  const { response } = await requireRootSession();
  if (response) return response;
  return NextResponse.json(
    { vaultAvailable: isVaultAvailable(), providers: await Promise.all(MANAGED_PROVIDERS.map(describeIntegration)) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const bodySchema = z.object({
  provider: z.string().max(40),
  action: z.enum(['save', 'test', ...VAULT_ACTIONS]),
  expectedVersion: z.number().int().min(0),
  fields: z.record(z.string(), z.string().max(600)).optional(),
});

export async function POST(request: Request) {
  const { session, response } = await requireRootSession();
  if (response || !session) return response;
  const foreign = crossOriginBlock(request);
  if (foreign) return foreign;

  const rate = await consumeRateLimit({ scope: 'admin:integrations', key: session.user.id, max: 40, windowMs: 60 * 60 * 1000 });
  if (!rate.allowed) return NextResponse.json({ error: 'Muitas operações seguidas. Aguarde alguns minutos.' }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  const { provider, action, expectedVersion, fields } = parsed.data;
  if (!getManagedProvider(provider)) return NextResponse.json({ error: 'Integração desconhecida.' }, { status: 404 });
  const actor = { id: session.user.id, role: 'ADMIN' };
  const audit = (name: string, result: 'success' | 'failure' = 'success') =>
    logAdminAction({ actor, action: `integration.${name}`, targetType: 'integration', targetIds: [provider], result });

  if (action === 'test') {
    // Testa a candidata, se houver; senão, a que está em uso.
    let candidate: Awaited<ReturnType<typeof readCandidate>> = null;
    try {
      candidate = await readCandidate(provider);
    } catch {
      return NextResponse.json({ error: 'Não foi possível ler a configuração salva. Salve novamente.' }, { status: 409 });
    }
    const current = candidate ? null : await resolveIntegration(provider);
    if (current && !['panel', 'env'].includes(current.source)) return NextResponse.json({ error: 'Não há configuração para testar.' }, { status: 400 });
    if (candidate && candidate.version !== expectedVersion) return NextResponse.json({ error: 'A configuração mudou. Recarregue.' }, { status: 409 });
    const outcome = await testProvider(provider, candidate?.fields ?? current!.fields);
    await recordTest(provider, expectedVersion, outcome.ok, outcome.message, Boolean(candidate), session.user.id);
    await audit('test', outcome.ok ? 'success' : 'failure');
    return NextResponse.json(outcome);
  }

  const result = action === 'save'
    ? await saveCandidate(provider, fields ?? {}, expectedVersion, session.user.id)
    : await applyVaultAction(provider, action, expectedVersion, session.user.id);
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  await audit(action);
  return NextResponse.json({ ok: true, version: result.version });
}
