import { UserRole } from '@prisma/client';
import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { getStoredUserRole } from '@/lib/admin';
import { hasAdminMfa } from '@/lib/admin-mfa';
import { permissionBlock } from '@/lib/authz/guard';

export async function requireModerationSession(permission?: string) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return { session: null, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const role = await getStoredUserRole(session.user.id);
  if (role !== UserRole.ADMIN && role !== UserRole.MODERATOR) return { session: null, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  // Administradores e moderadores precisam da segunda etapa por SMS (quando ligada).
  if (!(await hasAdminMfa(session.user.id))) return { session: null, response: NextResponse.json({ error: 'Confirme sua identidade por SMS para usar o painel.', code: 'ADMIN_MFA_REQUIRED' }, { status: 403 }) };
  if (permission) {
    const blocked = await permissionBlock({ role, email: session.user.email }, permission);
    if (blocked) return { session: null, response: blocked };
  }
  return { session: { ...session, user: { ...session.user, role } }, response: null };
}
