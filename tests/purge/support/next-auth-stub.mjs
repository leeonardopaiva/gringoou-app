/**
 * Só para os testes: no lugar do `next-auth` real. Reexporta tudo e troca `getServerSession` por uma versão que
 * não depende de uma requisição HTTP, mas que roda os MESMOS callbacks `jwt` e `session` do app
 * (lib/auth.ts). Assim "sessão derrubada" e "papel lido do banco" são exercitados de verdade.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const real = require('next-auth');

/** Define quem está logado nos próximos testes (null = visitante). */
export const setTestSession = (userId) => {
  globalThis.__testSessionUserId = userId ?? null;
};

export const getServerSession = async () => {
  const userId = globalThis.__testSessionUserId;
  if (!userId) return null;
  const { authOptions } = await import('@/lib/auth');
  const token = await authOptions.callbacks.jwt({ token: { sub: userId, id: userId } });
  return authOptions.callbacks.session({ session: { user: {}, expires: new Date(Date.now() + 3_600_000).toISOString() }, token });
};

export default real.default ?? real;
export const NextAuth = real.default ?? real;
