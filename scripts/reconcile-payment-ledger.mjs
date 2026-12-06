/**
 * Confere o registro financeiro (PaymentRecord) com os pagamentos do app e com o Stripe.
 *
 * Uso (na raiz do projeto):
 *   node --env-file=.env.local scripts/reconcile-payment-ledger.mjs            # só relata, nada é gravado
 *   node --env-file=.env.local scripts/reconcile-payment-ledger.mjs --apply    # aplica as correções seguras
 *
 * Produção: use scripts/prod-reconcile-payments.ps1 (pede a conexão e a chave do Stripe na hora, sem gravar em arquivo).
 * Sem STRIPE_SECRET_KEY só confere o banco; a conferência com o Stripe é pulada.
 * Diferença de valor nunca é corrigida sozinha.
 */
import { PrismaClient } from '@prisma/client';
import Stripe from 'stripe';
import { createLedgerReconcile } from './payment-ledger-core.mjs';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const allowRemote = args.has('--allow-remote');
const unknown = [...args].filter((arg) => !['--apply', '--allow-remote'].includes(arg));
const fail = (message) => { console.error(`\n[conferência] ${message}`); process.exit(1); };

if (unknown.length) fail(`Opção desconhecida: ${unknown.join(', ')}.`);
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) fail('Defina DATABASE_URL (ex.: node --env-file=.env.local scripts/reconcile-payment-ledger.mjs).');
let target;
try { target = new URL(url); } catch { fail('A URL do banco é inválida.'); }
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
if (!isLocal && !allowRemote) fail(`RECUSADO: o banco "${target.hostname}" não é local. Em produção use scripts/prod-reconcile-payments.ps1.`);

const prisma = new PrismaClient({ datasources: { db: { url } } });
const key = process.env.STRIPE_SECRET_KEY?.trim();
const stripe = key ? new Stripe(key) : null;

try {
  console.log(`[conferência] Banco: ${target.hostname}${target.pathname} (${isLocal ? 'local' : 'REMOTO'})`);
  console.log(`[conferência] Modo: ${apply ? 'APLICAR correções seguras' : 'SOMENTE RELATÓRIO'}${stripe ? ' + conferência com o Stripe' : ' (sem chave do Stripe: só o banco)'}`);
  const summary = await createLedgerReconcile({ prisma, stripe }).run({ apply });
  console.log('\n== Resultado ==');
  console.log(`  Pagamentos confirmados sem registro: ${summary.missing}`);
  console.log(`  Status diferente entre pagamento e registro: ${summary.statusDrift}`);
  if (stripe) {
    console.log(`  Conferidos no Stripe: ${summary.checked}`);
    console.log(`  Modo resolvido (teste/produção): ${summary.modeResolved}`);
    console.log(`  Reembolsados no Stripe e não no registro: ${summary.stripeRefunded}`);
    console.log(`  Não pagos no Stripe: ${summary.stripeUnpaid.length}${summary.stripeUnpaid.length ? ` -> ${summary.stripeUnpaid.join(', ')}` : ''}`);
    console.log(`  Valor diferente (NÃO corrigido sozinho): ${summary.amountMismatch.length}${summary.amountMismatch.length ? `\n    ${summary.amountMismatch.join('\n    ')}` : ''}`);
    if (summary.stripeErrors.length) console.log(`  Não consegui consultar: ${summary.stripeErrors.length}\n    ${summary.stripeErrors.join('\n    ')}`);
  }
  console.log(apply ? `\n  Correções aplicadas: ${summary.fixed}` : '\n  Nada foi alterado. Rode com --apply para aplicar as correções seguras.');
  const problems = summary.missing + summary.statusDrift + summary.stripeRefunded + summary.amountMismatch.length + summary.stripeUnpaid.length;
  if (problems && !apply) process.exitCode = 2;
} catch (error) {
  console.error('\n[conferência] Falhou.', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
