import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifra autenticada das credenciais guardadas no banco. A chave mestra (32 bytes em base64 ou hex) fica só no
 * ambiente do servidor: INTEGRATIONS_MASTER_KEY. O nome do provedor entra como dado autenticado, então um
 * valor cifrado de um provedor não serve em outro.
 */
export type SealedValue = { v: 1; iv: string; tag: string; data: string };

const masterKey = () => {
  const raw = process.env.INTEGRATIONS_MASTER_KEY?.trim();
  if (!raw) return null;
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
};

export const isVaultAvailable = () => Boolean(masterKey());

export function seal(provider: string, fields: Record<string, string>): SealedValue {
  const key = masterKey();
  if (!key) throw new Error('VAULT_UNAVAILABLE');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`integration:${provider}`));
  const data = Buffer.concat([cipher.update(JSON.stringify(fields), 'utf8'), cipher.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}

/** Lança erro se a chave mestra faltar, for outra, ou o valor tiver sido adulterado. */
export function open(provider: string, sealed: unknown): Record<string, string> {
  const key = masterKey();
  const value = sealed as SealedValue | null;
  if (!key) throw new Error('VAULT_UNAVAILABLE');
  if (!value || value.v !== 1) throw new Error('VAULT_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(`integration:${provider}`));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, 'base64')), decipher.final()]).toString('utf8'));
}
