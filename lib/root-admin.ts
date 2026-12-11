import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { hasAdminMfa } from '@/lib/admin-mfa';
import { logAdminAction } from '@/lib/admin-audit';

/**
 * Administrador raiz (desenvolvimento/dono do produto): definido apenas pela variável de ambiente
 * ROOT_ADMIN_EMAILS (um ou mais e-mails separados por vírgula). Os demais administradores usam o painel
 * normal e não enxergam Integrações, Planos e Cupons.
 */
const rootEmails = () =>
  (process.env.ROOT_ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

export function isRootAdminEmail(email?: string | null) {
  return Boolean(email && rootEmails().includes(email.trim().toLowerCase()));
}

/** Para rotas de API: exige sessão válida com e-mail raiz; devolve a resposta de erro pronta. */
export async function requireRootSession() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return { session: null, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (!isRootAdminEmail(session.user.email)) {
    // Só quem tem papel no painel é registrado: um membro comum não consegue encher o histórico.
    if (session.user.role === 'ADMIN' || session.user.role === 'MODERATOR') {
      await logAdminAction({ actor: { id: session.user.id, role: session.user.role }, action: 'access.denied', targetType: 'root_area', result: 'denied' });
    }
    return { session: null, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  if (!(await hasAdminMfa(session.user.id))) return { session: null, response: NextResponse.json({ error: 'Confirme sua identidade por SMS para usar o painel.', code: 'ADMIN_MFA_REQUIRED' }, { status: 403 }) };
  return { session, response: null };
}
