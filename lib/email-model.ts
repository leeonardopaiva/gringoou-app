import 'server-only';
import { Prisma } from '@prisma/client';
import { DEFAULT_EMAIL_MODEL, isEmailModel, type EmailModel } from '@/lib/email-layout';
import { prisma } from '@/lib/prisma';
import { USE_MOCKS } from '@/lib/server/mocks/config';

/**
 * Modelo padrão dos e-mails, escolhido em Admin > E-mails do sistema. Fica na tabela AppSetting (chave
 * "email.model"). Enviar e-mail nunca pode falhar por causa disso: sem tabela, sem registro, valor inválido
 * ou banco fora do ar, vale o último modelo conhecido ou o padrão.
 */
const KEY = 'email.model';
/** Máximo de tempo para uma troca valer em todas as instâncias. */
export const EMAIL_MODEL_CACHE_MS = 30_000;

let cached: { at: number; model: EmailModel } | null = null;
let lastKnown: EmailModel = DEFAULT_EMAIL_MODEL;

export const clearEmailModelCache = () => {
  cached = null;
  lastKnown = DEFAULT_EMAIL_MODEL;
};

export async function getEmailModel(): Promise<EmailModel> {
  if (cached && Date.now() - cached.at < EMAIL_MODEL_CACHE_MS) return cached.model;
  if (USE_MOCKS) return DEFAULT_EMAIL_MODEL;
  let model: EmailModel = DEFAULT_EMAIL_MODEL;
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY }, select: { value: true } });
    const value = (row?.value as { model?: unknown } | null)?.model;
    if (isEmailModel(value)) model = value;
  } catch (error) {
    // Tabela ainda não criada: vale o padrão. Outra falha: mantém o último modelo lido.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021')) {
      console.error('[email-model] não foi possível ler o modelo; usando o último conhecido', error instanceof Error ? error.name : 'unknown');
      return lastKnown;
    }
  }
  cached = { at: Date.now(), model };
  lastKnown = model;
  return model;
}

export async function setEmailModel(model: EmailModel, actorId: string) {
  const value = { model };
  await prisma.appSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value, updatedById: actorId },
    update: { value, updatedById: actorId, version: { increment: 1 } },
  });
  cached = { at: Date.now(), model };
  lastKnown = model;
}
