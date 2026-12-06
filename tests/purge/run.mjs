/**
 * Testes da exclusão de usuários e do reset de lançamento. Rodam SÓ em um banco local descartável
 * ("gringoou_test", no mesmo Postgres embutido do `npm run db:local`), nunca no banco de desenvolvimento.
 *
 *   npm run db:local          (em outro terminal)
 *   npm run test:purge
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const port = Number(process.env.LOCAL_DB_PORT ?? 54329);
const adminUrl = `postgresql://postgres:postgres@localhost:${port}/postgres`;
const testUrl = `postgresql://postgres:postgres@localhost:${port}/gringoou_test`;
for (const url of [adminUrl, testUrl]) {
  if (new URL(url).hostname !== 'localhost') throw new Error('Os testes só rodam em banco local.');
}

const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
try {
  const exists = await admin.$queryRaw`SELECT 1 FROM pg_database WHERE datname = 'gringoou_test'`;
  if (!exists.length) await admin.$executeRawUnsafe('CREATE DATABASE gringoou_test');
} catch (error) {
  console.error('Não consegui falar com o banco local. Ele está rodando? (npm run db:local)\n', error.message);
  process.exit(1);
} finally {
  await admin.$disconnect();
}

const env = { ...process.env, DATABASE_URL: testUrl, DIRECT_URL: testUrl };
delete env.STRIPE_SECRET_KEY;
delete env.CLOUDINARY_API_KEY;
delete env.CLOUDINARY_API_SECRET;
delete env.ABLY_API_KEY;
const shell = process.platform === 'win32';
const migrate = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'inherit', shell });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

const files = process.argv.slice(2).length ? process.argv.slice(2) : ['tests/purge/*.test.ts'];
const result = spawnSync(process.execPath, [
  '--import', './tests/purge/support/register.mjs', '--no-warnings', '--test', '--test-concurrency=1', ...files,
], { env, stdio: 'inherit', cwd: path.resolve(import.meta.dirname, '../..') });
process.exit(result.status ?? 1);
