/**
 * Permite rodar o código TypeScript do app direto no Node (sem build): resolve o alias "@/" e troca
 * "server-only" por um módulo vazio. Só para os testes locais.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../../..');
const candidates = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const supportUrl = (name) => pathToFileURL(path.join(import.meta.dirname, name)).href;
// Os provedores do next-auth são CommonJS com `exports.default`; no Node puro o import padrão viria embrulhado.
const providerShim = (specifier) => `data:text/javascript,${encodeURIComponent(`import { createRequire } from 'node:module';const m = createRequire(${JSON.stringify(pathToFileURL(path.join(root, 'package.json')).href)})(${JSON.stringify(specifier)});export default m.default ?? m;`)}`;

export async function resolve(specifier, context, next) {
  // Rotas e login rodam em teste sem servidor HTTP: sessão e cookies vêm de stubs (ver support/*-stub.mjs).
  if (specifier === 'next-auth') return { url: supportUrl('next-auth-stub.mjs'), shortCircuit: true };
  if (specifier === 'next/headers') return { url: supportUrl('next-headers-stub.mjs'), shortCircuit: true };
  if (/^next-auth\/providers\/[a-z]+$/.test(specifier)) return { url: providerShim(specifier), shortCircuit: true };
  if (specifier === 'server-only') return { url: 'data:text/javascript,export {}', shortCircuit: true };
  if (specifier.startsWith('@/')) {
    const base = path.join(root, specifier.slice(2));
    for (const suffix of candidates) {
      const file = base + suffix;
      if (existsSync(file) && statSync(file).isFile()) {
        // Arquivos JSON importados pelo app (ex.: base de cidades) precisam do atributo de tipo no Node puro.
        return { url: pathToFileURL(file).href, shortCircuit: true, ...(file.endsWith('.json') ? { importAttributes: { type: 'json' } } : {}) };
      }
    }
  }
  // Importações relativas sem extensão dentro do código do app.
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !['.ts', '.tsx', '.js', '.mjs', '.json'].includes(path.extname(specifier))) {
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
