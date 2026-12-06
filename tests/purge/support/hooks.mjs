/**
 * Permite rodar o código TypeScript do app direto no Node (sem build): resolve o alias "@/" e troca
 * "server-only" por um módulo vazio. Só para os testes locais.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../../..');
const candidates = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

export async function resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export {}', shortCircuit: true };
  if (specifier.startsWith('@/')) {
    const base = path.join(root, specifier.slice(2));
    for (const suffix of candidates) {
      const file = base + suffix;
      if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
  }
  // Importações relativas sem extensão dentro do código do app.
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !path.extname(specifier)) {
    const base = path.resolve(path.dirname(new URL(context.parentURL).pathname.replace(/^\/([A-Za-z]:)/, '$1')), specifier);
    for (const suffix of ['.ts', '.tsx', '/index.ts']) {
      if (existsSync(base + suffix)) return { url: pathToFileURL(base + suffix).href, shortCircuit: true };
    }
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    // O Next publica 'next/server' sem extensão; o Node em modo ESM puro precisa do .js.
    if (specifier.startsWith('next/') && !path.extname(specifier)) return next(`${specifier}.js`, context);
    throw error;
  }
}
