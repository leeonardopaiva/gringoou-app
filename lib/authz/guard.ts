import 'server-only';
import { NextResponse } from 'next/server';
import { getPermissionDefinition, PERMISSIONS, roleAllows, type RoleKey } from '@/lib/authz/catalog';
import { getCurrentPolicy } from '@/lib/authz/policy';
import { breakerBlock } from '@/lib/breakers';
import { isRootAdminEmail } from '@/lib/root-admin';

export type PermissionSubject = { role?: string | null; email?: string | null };

const denied = () =>
  NextResponse.json({ error: 'Seu perfil não tem permissão para fazer isso.', code: 'PERMISSION_DENIED' }, { status: 403 });

/**
 * Autorização de uma ação, depois de a rota já ter confirmado a sessão: funcionalidade ligada e permissão do
 * perfil. Devolve a resposta de recusa pronta ou null. Não substitui as regras da própria rota (dono do
 * recurso, região, suspensão): só pode restringir mais.
 */
export async function permissionBlock(subject: PermissionSubject, key: string): Promise<NextResponse | null> {
  const definition = getPermissionDefinition(key);
  if (!definition) return denied();

  if (definition.feature) {
    const paused = await breakerBlock(definition.feature);
    if (paused) return paused;
  }

  const root = isRootAdminEmail(subject.email);
  if (definition.protected) return root ? null : denied();
  // O administrador raiz nunca é restringido pela matriz (é quem a altera).
  if (root) return null;

  const role = (subject.role || 'USER') as RoleKey;
  if (!definition.roles.includes(role)) return denied();
  try {
    const { denials } = await getCurrentPolicy();
    return roleAllows(role, key, denials) ? null : denied();
  } catch (error) {
    console.error('[authz] não foi possível ler a política de acesso', key, error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Não foi possível confirmar sua permissão agora. Tente novamente.', code: 'POLICY_UNAVAILABLE' }, { status: 503 });
  }
}

/**
 * Permissões que valem para esta pessoa, para a interface se ajustar (o servidor continua decidindo a cada
 * ação). Não considera funcionalidades pausadas. Se a política não puder ser lida, não libera nada.
 */
export async function effectivePermissions(subject: PermissionSubject): Promise<Set<string>> {
  const role = (subject.role || 'USER') as RoleKey;
  const root = isRootAdminEmail(subject.email);
  if (root) return new Set(PERMISSIONS.filter((item) => item.protected || item.roles.includes(role)).map((item) => item.key));
  try {
    const { denials } = await getCurrentPolicy();
    return new Set(PERMISSIONS.filter((item) => !item.protected && roleAllows(role, item.key, denials)).map((item) => item.key));
  } catch {
    return new Set();
  }
}
