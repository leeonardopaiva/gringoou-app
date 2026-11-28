import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

/**
 * Recebe os relatórios de violação da política de segurança de conteúdo (CSP) em modo de observação.
 * Só registra o essencial no log do servidor (sem cookies, sem corpo completo) para a gente ver, na
 * Vercel, se alguma política mais rígida quebraria algo antes de ela ser aplicada de verdade.
 */
export async function POST(request: Request) {
  const text = await request.text().catch(() => '');
  if (text.length > 8_000) return new NextResponse(null, { status: 204 });

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const report = (parsed['csp-report'] ?? (Array.isArray(parsed) ? (parsed[0] as { body?: unknown })?.body : parsed)) as Record<string, unknown> | undefined;
    const clip = (value: unknown) => (typeof value === 'string' ? value.slice(0, 200) : undefined);
    console.warn('[csp-report]', JSON.stringify({
      directive: clip(report?.['violated-directive'] ?? report?.effectiveDirective),
      blocked: clip(report?.['blocked-uri'] ?? report?.blockedURL),
      page: clip(report?.['document-uri'] ?? report?.documentURL),
    }));
  } catch {
    // relatório inválido: ignora
  }

  return new NextResponse(null, { status: 204 });
}
