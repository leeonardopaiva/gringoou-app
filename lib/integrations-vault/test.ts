import 'server-only';
import { testSentryAccess } from '@/lib/sentry-api';

/** Teste de conexão: só leitura, endereços fixos no código (nada vindo do painel), com tempo limite. */
const call = async (url: string, headers: Record<string, string>) => {
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(8_000), cache: 'no-store' });
  if (response.ok) return { ok: true, message: 'Conexão aceita pelo provedor.' };
  return { ok: false, message: response.status === 401 || response.status === 403 ? 'O provedor recusou a credencial.' : `O provedor respondeu HTTP ${response.status}.` };
};

export async function testProvider(provider: string, fields: Record<string, string>): Promise<{ ok: boolean; message: string }> {
  try {
    if (provider === 'gemini') return await call('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': fields.apiKey });
    if (provider === 'anthropic') return await call('https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': fields.apiKey, 'anthropic-version': '2023-06-01' });
    if (provider === 'sentry') return await testSentryAccess(fields);
    return { ok: false, message: 'Este provedor não tem teste.' };
  } catch {
    return { ok: false, message: 'Não foi possível falar com o provedor.' };
  }
}
