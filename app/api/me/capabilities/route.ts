import { NextResponse } from 'next/server';
import { effectivePermissions } from '@/lib/authz/guard';
import { getServerAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';

/** O que a pessoa logada pode fazer, para a tela se ajustar. Quem decide de verdade é cada rota. */
export async function GET() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const permissions = await effectivePermissions({ role: session.user.role, email: session.user.email });
  return NextResponse.json({ permissions: [...permissions] }, { headers: { 'Cache-Control': 'no-store' } });
}
