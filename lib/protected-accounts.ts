import 'server-only';
import { isConfiguredAdminEmail } from '@/lib/admin';
import { isRootAdminEmail } from '@/lib/root-admin';

/**
 * As contas privilegiadas são reconhecidas pelo e-mail (ROOT_ADMIN_EMAILS e ADMIN_EMAILS). Por isso quem não é
 * administrador raiz não pode, pelo painel: mudar o e-mail ou o perfil da conta raiz, mudar o e-mail de um
 * administrador protegido, nem atribuir um e-mail protegido a qualquer conta.
 * Devolve o motivo da recusa ou null.
 */
export function protectedAccountViolation(input: {
  actorEmail?: string | null;
  target: { email: string | null; role: string };
  next: { email: string | null | undefined; role: string };
}): string | null {
  if (isRootAdminEmail(input.actorEmail)) return null;
  const before = input.target.email?.trim().toLowerCase() || null;
  const after = input.next.email === undefined ? before : input.next.email?.trim().toLowerCase() || null;
  if (isRootAdminEmail(before) && (after !== before || input.next.role !== input.target.role)) {
    return 'O e-mail e o perfil do Super Administrador não podem ser alterados por outra pessoa.';
  }
  if (after === before) return null;
  if (isConfiguredAdminEmail(before)) return 'O e-mail de um administrador protegido não pode ser alterado por aqui.';
  if (isRootAdminEmail(after) || isConfiguredAdminEmail(after)) return 'Este e-mail é reservado e não pode ser atribuído por aqui.';
  return null;
}
