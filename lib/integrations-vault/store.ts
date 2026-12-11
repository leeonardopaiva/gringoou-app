import 'server-only';
import { Prisma, type IntegrationConfig } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { USE_MOCKS } from '@/lib/server/mocks/config';
import { isVaultAvailable, open, seal } from '@/lib/integrations-vault/crypto';
import { getManagedProvider, type ManagedProvider } from '@/lib/integrations-vault/providers';

/**
 * De onde vem a credencial em uso:
 *   panel    -> configuração ativada no painel (tem precedência);
 *   env      -> variável de ambiente (nada ativado no painel);
 *   disabled -> desligada de propósito: a variável de ambiente NÃO é usada;
 *   error    -> existe configuração ativa que não pôde ser lida: não troca de conta em silêncio;
 *   none     -> nada configurado.
 */
export type CredentialSource = 'panel' | 'env' | 'disabled' | 'error' | 'none';
export type Resolved = { source: CredentialSource; fields: Record<string, string> };

/** Propagação entre instâncias: no máximo este tempo. Na instância que salvou, é imediata. */
export const INTEGRATION_CACHE_MS = 30_000;
const cache = new Map<string, { at: number; value: Resolved }>();
export const clearIntegrationCache = (provider?: string) => {
  if (provider) cache.delete(provider);
  else cache.clear();
};

const fromEnv = (definition: ManagedProvider): Resolved => {
  const fields: Record<string, string> = {};
  for (const field of definition.fields) {
    const value = field.env.map((name) => process.env[name]?.trim()).find(Boolean);
    if (value) fields[field.name] = value;
  }
  const complete = definition.fields.every((field) => !field.required || fields[field.name]);
  return { source: complete ? 'env' : 'none', fields: complete ? fields : {} };
};

const readRow = async (provider: string): Promise<IntegrationConfig | null> => {
  if (USE_MOCKS) return null;
  try {
    return await prisma.integrationConfig.findUnique({ where: { provider } });
  } catch (error) {
    // Tabela ainda não criada: não há configuração de painel possível.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') return null;
    throw error;
  }
};

export async function resolveIntegration(provider: string): Promise<Resolved> {
  const definition = getManagedProvider(provider);
  if (!definition) return { source: 'none', fields: {} };
  const hit = cache.get(provider);
  if (hit && Date.now() - hit.at < INTEGRATION_CACHE_MS) return hit.value;

  let value: Resolved;
  try {
    const row = await readRow(provider);
    if (row?.disabled) value = { source: 'disabled', fields: {} };
    else if (row?.active) {
      try {
        value = { source: 'panel', fields: open(provider, row.active) };
      } catch {
        console.error('[integrations] não foi possível decifrar a configuração ativa', provider);
        value = { source: 'error', fields: {} };
      }
    } else value = fromEnv(definition);
  } catch (error) {
    // Banco fora: mantém o que já se sabia; sem isso, não arrisca ignorar uma desativação.
    console.error('[integrations] não foi possível ler a configuração', provider, error instanceof Error ? error.name : 'unknown');
    return hit?.value ?? { source: 'error', fields: {} };
  }
  cache.set(provider, { at: Date.now(), value });
  return value;
}

export const getIntegrationSecret = async (provider: string, field = 'apiKey') => (await resolveIntegration(provider)).fields[field] || null;

const mask = (value: string) => `••••${value.slice(-4)}`;

/** Visão para a tela: segredos sempre mascarados; o valor nunca sai do servidor. */
export async function describeIntegration(provider: ManagedProvider) {
  const row = await readRow(provider.id);
  const resolved = await resolveIntegration(provider.id);
  const view = (fields: Record<string, string> | null) =>
    fields ? Object.fromEntries(provider.fields.map((field) => [field.name, fields[field.name] ? (field.secret ? mask(fields[field.name]) : fields[field.name]) : ''])) : null;
  const read = (sealed: unknown) => {
    if (!sealed) return null;
    try {
      return open(provider.id, sealed);
    } catch {
      return null;
    }
  };
  return {
    id: provider.id,
    name: provider.name,
    category: provider.category,
    description: provider.description,
    fields: provider.fields.map(({ name, label, secret, required }) => ({ name, label, secret, required })),
    source: resolved.source,
    current: view(resolved.source === 'disabled' ? null : resolved.fields),
    candidate: view(read(row?.candidate)),
    candidateTestOk: row?.candidateTestOk ?? null,
    hasPanelActive: Boolean(row?.active),
    hasPrevious: Boolean(row?.previous),
    disabled: Boolean(row?.disabled),
    version: row?.version ?? 0,
    lastTestAt: row?.lastTestAt?.toISOString() ?? null,
    lastTestOk: row?.lastTestOk ?? null,
    lastTestMessage: row?.lastTestMessage ?? null,
    updatedAt: row?.updatedAt?.toISOString() ?? null,
  };
}

export type VaultResult = { ok: true; version: number } | { ok: false; status: number; error: string; code: string };
const fail = (status: number, code: string, error: string): VaultResult => ({ ok: false, status, code, error });
const conflict = () => fail(409, 'VERSION_CONFLICT', 'A configuração mudou enquanto você editava. Recarregue e revise de novo.');

/** Grava só se a linha ainda estiver na versão que a pessoa viu. */
async function write(provider: string, expectedVersion: number, actorId: string, data: Prisma.IntegrationConfigUncheckedUpdateInput): Promise<VaultResult> {
  const next = { ...data, updatedById: actorId, version: expectedVersion + 1 };
  try {
    if (expectedVersion === 0) {
      await prisma.integrationConfig.create({ data: { ...(next as Prisma.IntegrationConfigUncheckedCreateInput), provider } });
    } else {
      const result = await prisma.integrationConfig.updateMany({ where: { provider, version: expectedVersion }, data: next });
      if (!result.count) return conflict();
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return conflict();
    throw error;
  }
  clearIntegrationCache(provider);
  return { ok: true, version: expectedVersion + 1 };
}

/** Salva uma configuração candidata. Campo secreto em branco mantém o valor atual; valor mascarado é recusado. */
export async function saveCandidate(provider: string, input: Record<string, string>, expectedVersion: number, actorId: string): Promise<VaultResult> {
  const definition = getManagedProvider(provider);
  if (!definition) return fail(404, 'UNKNOWN_PROVIDER', 'Integração desconhecida.');
  if (!isVaultAvailable()) return fail(503, 'VAULT_UNAVAILABLE', 'Defina INTEGRATIONS_MASTER_KEY no servidor para guardar credenciais pelo painel.');
  if (Object.keys(input).some((name) => !definition.fields.some((field) => field.name === name))) return fail(400, 'INVALID_FIELD', 'Campo desconhecido.');
  const row = await readRow(provider);
  let base: Record<string, string> = {};
  try {
    if (row?.candidate) base = open(provider, row.candidate);
    else if (row?.active) base = open(provider, row.active);
  } catch {
    base = {};
  }
  const fields: Record<string, string> = {};
  for (const field of definition.fields) {
    const typed = input[field.name]?.trim() ?? '';
    if (/[•…*]/.test(typed)) return fail(400, 'MASKED_VALUE', `${field.label}: digite o valor completo ou deixe em branco para manter.`);
    const value = typed || base[field.name] || '';
    if (!value && field.required) return fail(400, 'REQUIRED_FIELD', `Preencha: ${field.label}.`);
    if (value && !field.pattern.test(value)) return fail(400, 'INVALID_FIELD', `${field.label}: formato inválido.`);
    if (value) fields[field.name] = value;
  }
  return write(provider, expectedVersion, actorId, { candidate: seal(provider, fields), candidateTestOk: null });
}

export async function readCandidate(provider: string) {
  const row = await readRow(provider);
  if (!row?.candidate) return null;
  return { version: row.version, fields: open(provider, row.candidate) };
}

/** O resultado vale só para a versão testada: se mudou durante o teste, nada é marcado. */
export async function recordTest(provider: string, version: number, ok: boolean, message: string, candidate: boolean, actorId: string) {
  const data = { lastTestAt: new Date(), lastTestOk: ok, lastTestMessage: message.slice(0, 200), updatedById: actorId, ...(candidate ? { candidateTestOk: ok } : {}) };
  if (version === 0) await prisma.integrationConfig.create({ data: { ...data, provider } }).catch(() => undefined);
  else await prisma.integrationConfig.updateMany({ where: { provider, version }, data });
}

export const VAULT_ACTIONS = ['activate', 'discard', 'rollback', 'use-env', 'disable', 'enable'] as const;
export type VaultAction = (typeof VAULT_ACTIONS)[number];

export async function applyVaultAction(provider: string, action: VaultAction, expectedVersion: number, actorId: string): Promise<VaultResult> {
  if (!getManagedProvider(provider)) return fail(404, 'UNKNOWN_PROVIDER', 'Integração desconhecida.');
  const row = await readRow(provider);
  if ((row?.version ?? 0) !== expectedVersion) return conflict();
  const json = (value: Prisma.JsonValue | null | undefined) => (value ?? Prisma.DbNull) as Prisma.InputJsonValue;
  switch (action) {
    case 'disable':
      return write(provider, expectedVersion, actorId, { disabled: true });
    case 'enable':
      return write(provider, expectedVersion, actorId, { disabled: false });
    case 'discard':
      return write(provider, expectedVersion, actorId, { candidate: Prisma.DbNull, candidateTestOk: null });
    case 'activate':
      if (!row?.candidate) return fail(400, 'NO_CANDIDATE', 'Não há configuração nova para ativar.');
      if (row.candidateTestOk !== true) return fail(409, 'NOT_VALIDATED', 'Teste a configuração com sucesso antes de ativar.');
      return write(provider, expectedVersion, actorId, { active: json(row.candidate), previous: json(row.active), candidate: Prisma.DbNull, candidateTestOk: null, disabled: false });
    case 'rollback':
      if (!row?.previous) return fail(400, 'NO_PREVIOUS', 'Não há configuração anterior.');
      return write(provider, expectedVersion, actorId, { active: json(row.previous), previous: json(row.active) });
    case 'use-env':
      if (!row?.active) return fail(400, 'NO_ACTIVE', 'Já está usando a variável de ambiente.');
      return write(provider, expectedVersion, actorId, { active: Prisma.DbNull, previous: json(row.active), disabled: false });
  }
}
