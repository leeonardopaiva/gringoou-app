/**
 * Uso ÚNICO, antes do lançamento: zera os dados de teste de anúncios e de comportamento.
 *
 * Uso (na raiz do projeto):
 *   node --env-file=.env.local scripts/reset-launch-data.mjs            # SIMULAÇÃO: só mostra, nada é gravado
 *   node --env-file=.env.local scripts/reset-launch-data.mjs --apply    # apaga no banco local, pedindo confirmação
 *
 * Produção: use scripts/prod-reset-launch.ps1 (pede a conexão na hora e não grava credencial em arquivo).
 *
 * Apaga: banners ligados a contas Ads (com pagamentos, cobranças, impressões e cadastros), todos os avisos
 * de anúncios, usos de cupom e eventos de análise. Banners institucionais (sem conta Ads) ficam, sem
 * impressões, cobranças e cadastros e com o gasto zerado, EXCETO os que têm pagamento registrado: desses nada
 * é apagado nem zerado, e os pagamentos aparecem no relatório.
 * Preserva todo o resto (usuários, negócios, conteúdo, contas Ads, lista de espera, convites, planos,
 * cupons, regras de UTM e regiões).
 *
 * Travas: aborta se algum pagamento a apagar for de produção ou de origem não verificada, ou se houver
 * campanha paga sem pagamento nem cupom registrado; antes de apagar, EXPIRA no Stripe os checkouts em aberto
 * que não sejam de teste (se não conseguir, ou se algum já foi pago, aborta sem apagar nada); e só roda UMA
 * vez por banco (deixa um marcador em VerificationToken, gravado na mesma transação).
 */
import { createInterface } from 'node:readline';
import { Prisma, PrismaClient } from '@prisma/client';
import Stripe from 'stripe';
import { CONFIRM_PHRASE, ResetBlockedError, createLaunchReset } from './launch-reset-core.mjs';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const allowRemote = args.has('--allow-remote');
const unknownArgs = [...args].filter((arg) => !['--apply', '--allow-remote'].includes(arg));

const fail = (message) => {
  console.error(`\n[reset] ${message}`);
  process.exit(1);
};

if (unknownArgs.length) fail(`Opção desconhecida: ${unknownArgs.join(', ')}. Use --apply para apagar.`);
// Conexão direta quando existir: a transação longa não deve passar pelo pooler.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) fail('Defina DATABASE_URL (ex.: node --env-file=.env.local scripts/reset-launch-data.mjs).');
let target;
try {
  target = new URL(url);
} catch {
  fail('A URL do banco é inválida.');
}
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
if (!isLocal && !allowRemote) fail(`RECUSADO: o banco "${target.hostname}" não é local. Em produção use scripts/prod-reset-launch.ps1.`);
const databaseLabel = `${target.hostname}${target.port ? `:${target.port}` : ''}${target.pathname}`;

const prisma = new PrismaClient({ datasources: { db: { url } } });
const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
const stripe = stripeKey ? new Stripe(stripeKey) : null;
const reset = createLaunchReset({ prisma, stripe });

const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
const ask = async (question) => {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  return done ? '' : value.trim();
};

async function main() {
  console.log(`[reset] Banco: ${databaseLabel} (${isLocal ? 'local' : 'REMOTO'})`);
  console.log(`[reset] Modo: ${apply ? 'APAGAR (com confirmação)' : 'SIMULAÇÃO (nada será gravado)'}`);
  if (!stripe) console.log('[reset] Sem chave do Stripe: pagamentos "pi_" não podem ser verificados e BLOQUEIAM o reset.');
  const marker = await reset.readMarker(prisma);
  if (marker) {
    console.log(`\n[reset] TRAVADO: o reset já foi executado neste banco (${marker.identifier}). Nada foi alterado.`);
    process.exitCode = 1;
    return;
  }
  const { blockers, seen, openPayments } = await reset.report();

  if (blockers.length) {
    console.log('\n[reset] ABORTADO: há pagamento de produção ou de origem não verificada, ou campanha paga sem registro. Nada foi alterado.');
    process.exitCode = 1;
    return;
  }
  if (!apply) {
    console.log('\n[reset] Simulação concluída. Nada foi alterado. Para apagar, rode com --apply.');
    return;
  }

  console.log(`\nIsto APAGA os dados listados no banco ${databaseLabel}. Não há como desfazer.`);
  if ((await ask(`Digite ${CONFIRM_PHRASE} para continuar: `)) !== CONFIRM_PHRASE) {
    console.log('\n[reset] Cancelado. Nada foi alterado.');
    return;
  }

  // Depois da confirmação e antes de apagar: o que ainda poderia ser pago no Stripe é conferido de novo e encerrado.
  const closed = await reset.closeOpenCheckouts(openPayments);
  if (closed) console.log(`\n[reset] ${closed} checkout(s) em aberto encerrado(s) no Stripe.`);

  const result = await reset.wipe(seen, Prisma.TransactionIsolationLevel.Serializable);
  console.log('\n== Feito ==');
  for (const [name, count] of Object.entries(result)) console.log(`  ${name}: ${count}`);
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : error;
  if (error instanceof ResetBlockedError) console.error(`\n[reset] ABORTADO sem apagar nada. ${message}`);
  else console.error('\n[reset] Falhou; a transação foi desfeita.', message);
  process.exitCode = 1;
} finally {
  input.close();
  await prisma.$disconnect();
}
