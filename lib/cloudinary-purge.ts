import 'server-only';

import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';

/**
 * Apaga no Cloudinary as imagens de conteúdo que já saiu do banco. Só mexe em arquivos da nossa conta
 * que nenhum outro registro usa. Nunca desfaz a exclusão do banco: o que não der para apagar é devolvido.
 *
 * DESATIVADA por padrão: sem CLOUDINARY_API_KEY e CLOUDINARY_API_SECRET nada é consultado nem apagado, e o
 * resultado só lista as imagens que ficaram, para o admin remover à mão.
 */

/** Todas as colunas que guardam endereço de imagem (ou link que pode apontar para uma). */
const URL_COLUMNS: Array<[table: string, columns: string[], arrays: string[]]> = [
  ['User', ['image', 'coverImageUrl'], ['galleryUrls']],
  ['Business', ['imageUrl', 'website'], ['galleryUrls']],
  ['Event', ['imageUrl', 'externalUrl'], ['galleryUrls']],
  ['Job', ['imageUrl', 'contactUrl'], ['galleryUrls']],
  ['Housing', ['imageUrl', 'contactUrl'], ['galleryUrls']],
  ['CommunityPost', ['imageUrl', 'externalUrl'], []],
  ['CommunityGroup', ['imageUrl', 'coverImageUrl'], []],
  ['MarketplaceItem', ['imageUrl'], ['galleryUrls']],
  ['Banner', ['imageUrl', 'targetUrl'], []],
  ['AdAccount', ['logoUrl'], []],
  ['NewsArticle', ['imageUrl', 'externalUrl'], []],
];

const REQUEST_TIMEOUT_MS = 5_000;
const BATCH_SIZE = 5;
/** Teto por exclusão, para a rota não estourar o tempo; o que faltar é listado. */
const TOTAL_BUDGET_MS = 10_000;

export type CloudinaryAsset = { url: string; publicId: string; pathId: string };

const cloudName = () => process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() || '';

const isTransformation = (segment: string) => segment.includes(',') || /^[a-z]{1,3}_[^/]+$/.test(segment);

/** Lê uma URL de imagem da NOSSA conta; qualquer outra coisa devolve null. */
export function parseCloudinaryAsset(url: string, cloud = cloudName()): CloudinaryAsset | null {
  if (!cloud) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== 'res.cloudinary.com') return null;
  const [account, resourceType, deliveryType, ...rest] = parsed.pathname.split('/').filter(Boolean);
  if (account !== cloud || resourceType !== 'image' || deliveryType !== 'upload' || !rest.length) return null;
  const version = rest.findIndex((segment) => /^v\d+$/.test(segment));
  let segments = rest.slice(version + 1);
  if (version < 0) while (segments.length > 1 && isTransformation(segments[0])) segments = segments.slice(1);
  const pathId = segments.join('/').replace(/\.[A-Za-z0-9]{2,5}$/, '');
  if (!pathId) return null;
  try {
    return { url, pathId, publicId: decodeURIComponent(pathId) };
  } catch {
    return null;
  }
}

async function stillReferenced(pathIds: string[]) {
  const clauses = URL_COLUMNS.map(([table, columns, arrays]) => {
    const values = [...columns.map((column) => `"${column}"`), ...arrays.map((column) => `array_to_string("${column}", ' ')`)];
    return `EXISTS (SELECT 1 FROM "${table}" WHERE position(n.needle in concat_ws(' ', ${values.join(', ')})) > 0)`;
  });
  const rows = await prisma.$queryRawUnsafe<Array<{ needle: string }>>(
    `SELECT n.needle FROM unnest($1::text[]) AS n(needle) WHERE ${clauses.join(' OR ')}`,
    pathIds,
  );
  return new Set(rows.map((row) => row.needle));
}

async function destroyAsset(publicId: string, apiKey: string, apiSecret: string) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  // Assinatura do Cloudinary: parâmetros em ordem alfabética seguidos do segredo.
  const signature = createHash('sha1').update(`invalidate=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`).digest('hex');
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName())}/image/destroy`, {
    method: 'POST',
    body: new URLSearchParams({ public_id: publicId, invalidate: 'true', timestamp, api_key: apiKey, signature }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const payload = (await response.json().catch(() => null)) as { result?: string } | null;
  if (!response.ok || (payload?.result !== 'ok' && payload?.result !== 'not found')) {
    throw new Error(`Cloudinary destroy failed (${response.status})`);
  }
}

export type ImagePurgeResult = { deleted: number; inUse: number; leftover: string[] };

/** Chamar só DEPOIS do commit, com as URLs do conteúdo que foi apagado. */
export async function purgeCloudinaryImages(urls: string[]): Promise<ImagePurgeResult> {
  const assets = new Map<string, CloudinaryAsset>();
  for (const url of urls) {
    const asset = parseCloudinaryAsset(url);
    if (asset) assets.set(asset.publicId, asset);
  }
  const result: ImagePurgeResult = { deleted: 0, inUse: 0, leftover: [] };
  if (!assets.size) return result;

  const list = Array.from(assets.values());
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!apiKey || !apiSecret) {
    // Sem as credenciais a limpeza não roda: nem consulta o banco. Tudo o que seria apagado é listado.
    result.leftover = list.map((asset) => asset.url);
    return result;
  }
  try {
    const referenced = await stillReferenced(list.map((asset) => asset.pathId));
    const orphans = list.filter((asset) => !referenced.has(asset.pathId));
    result.inUse = list.length - orphans.length;
    const startedAt = Date.now();
    for (let start = 0; start < orphans.length; start += BATCH_SIZE) {
      const batch = orphans.slice(start, start + BATCH_SIZE);
      if (Date.now() - startedAt > TOTAL_BUDGET_MS) {
        result.leftover.push(...batch.map((asset) => asset.url));
        continue;
      }
      await Promise.all(batch.map(async (asset) => {
        try {
          await destroyAsset(asset.publicId, apiKey, apiSecret);
          result.deleted += 1;
        } catch (error) {
          console.error('Failed to delete a Cloudinary image', { message: error instanceof Error ? error.message : 'unknown' });
          result.leftover.push(asset.url);
        }
      }));
    }
  } catch (error) {
    console.error('Cloudinary cleanup failed', { message: error instanceof Error ? error.name : 'unknown' });
    result.leftover = list.map((asset) => asset.url);
  }
  return result;
}
