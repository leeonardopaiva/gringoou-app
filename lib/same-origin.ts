import { NextResponse } from 'next/server';

/** Defesa extra contra CSRF nas escritas sensíveis (o cookie de sessão já é SameSite=Lax). */
export function crossOriginBlock(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
  try {
    if (new URL(origin).host === host) return null;
  } catch {
    // origem inválida
  }
  return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403 });
}
