import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { USE_MOCKS } from '@/lib/server/mocks/config';
import { diffDenials, isDynamicPermission, getPermissionDefinition, ROLE_KEYS, sanitizeDenials, type Denials, type RoleKey } from '@/lib/authz/catalog';

/**
 * Política de acesso versionada. Cada versão é uma linha imutável com a lista completa de bloqueios; a maior
 * vale. Não há cache: a leitura é uma consulta indexada, feita só em ações de escrita e rotas do admin, então
 * um bloqueio vale na requisição seguinte, em todas as instâncias.
 */
export type Policy = { version: number; denials: Denials };

export async function getCurrentPolicy(): Promise<Policy> {
  // Modo de dados fictícios (só desenvolvimento): não há banco para consultar.
  if (USE_MOCKS) return { version: 0, denials: {} };
  try {
    const latest = await prisma.accessPolicyRevision.findFirst({ orderBy: { version: 'desc' }, select: { version: true, denials: true } });
    return latest ? { version: latest.version, denials: sanitizeDenials(latest.denials) } : { version: 0, denials: {} };
  } catch (error) {
    // Tabela ainda não criada (migration pendente): não há como existir bloqueio salvo, vale o padrão do código.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') return { version: 0, denials: {} };
    // Qualquer outra falha sobe: quem chama recusa a ação, para não reativar uma permissão revogada.
    throw error;
  }
}

export type SaveResult =
  | { ok: true; version: number; changes: ReturnType<typeof diffDenials> }
  | { ok: false; status: number; error: string; code: string };

const conflict: SaveResult = { ok: false, status: 409, code: 'POLICY_CONFLICT', error: 'As permissões mudaram enquanto você editava. Recarregue e revise de novo.' };

/** Rejeita (em vez de ignorar) pedidos com perfil, permissão desconhecida, protegida ou fora do perfil. */
export function findInvalidDenial(input: Record<string, unknown>): string | null {
  for (const [role, list] of Object.entries(input)) {
    if (!ROLE_KEYS.includes(role as RoleKey) || !Array.isArray(list)) return role;
    for (const key of list) {
      if (typeof key !== 'string' || !isDynamicPermission(key) || !getPermissionDefinition(key)!.roles.includes(role as RoleKey)) return `${role}:${String(key)}`;
    }
  }
  return null;
}

export async function savePolicy(input: { denials: Record<string, unknown>; expectedVersion: number; note?: string | null; actorId: string }): Promise<SaveResult> {
  const invalid = findInvalidDenial(input.denials);
  if (invalid) return { ok: false, status: 400, code: 'INVALID_PERMISSION', error: `Permissão inválida ou protegida: ${invalid.slice(0, 80)}` };
  const current = await getCurrentPolicy();
  if (current.version !== input.expectedVersion) return conflict;
  const denials = sanitizeDenials(input.denials);
  const changes = diffDenials(current.denials, denials);
  if (!changes.length) return { ok: false, status: 400, code: 'NO_CHANGES', error: 'Nada mudou.' };
  try {
    const created = await prisma.accessPolicyRevision.create({
      data: { version: current.version + 1, denials, changes, note: input.note?.trim().slice(0, 300) || null, actorId: input.actorId },
      select: { version: true },
    });
    return { ok: true, version: created.version, changes };
  } catch (error) {
    // Duas gravações ao mesmo tempo: a restrição única de `version` deixa passar só uma.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return conflict;
    throw error;
  }
}
