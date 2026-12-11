import { UserRole } from '@prisma/client';
import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { hasAdminMfa } from '@/lib/admin-mfa';
import { getStoredUserRole } from '@/lib/admin';
import { permissionBlock } from '@/lib/authz/guard';

/** `permission` (lib/authz/catalog.ts) permite ao Super Administrador revogar o módulo dos demais. */
export async function requireAdminSession(permission?: string) {
  const session = await getServerAuthSession();

  if (!session?.user?.id) {
    return {
      session: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const effectiveRole = await getStoredUserRole(session.user.id);

  if (effectiveRole !== UserRole.ADMIN) {
    return {
      session: null,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  // Segunda etapa por SMS (quando ligada): sem ela, nenhuma rota do admin responde.
  if (!(await hasAdminMfa(session.user.id))) {
    return {
      session: null,
      response: NextResponse.json({ error: 'Confirme sua identidade por SMS para usar o painel.', code: 'ADMIN_MFA_REQUIRED' }, { status: 403 }),
    };
  }

  if (permission) {
    const blocked = await permissionBlock({ role: effectiveRole, email: session.user.email }, permission);
    if (blocked) return { session: null, response: blocked };
  }

  return {
    session: {
      ...session,
      user: {
        ...session.user,
        role: UserRole.ADMIN,
      },
    },
    response: null,
  };
}
