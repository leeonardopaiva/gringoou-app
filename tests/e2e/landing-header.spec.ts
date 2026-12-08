import { expect, test, type Page } from '@playwright/test';

/**
 * O cabeçalho da landing não pode "pular" entre as páginas: mesma altura, mesmo recuo e mesma posição de
 * logo, menu e botão "Entre na comunidade". Compara as caixas (bounding boxes) nas 4 rotas e em 3 larguras.
 */
const ROUTES = ['/', '/landing/community', '/landing/for-business', '/landing/contact'];
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
];
const TOLERANCE = 1; // px

type Box = { x: number; y: number; width: number; height: number };

async function measure(page: Page) {
  const header = page.locator('header#topo');
  await expect(header).toBeVisible();
  const logo = header.locator('a[href="/"]:visible').first();
  // Há um botão no desktop e outro no celular; só um deles aparece em cada largura.
  const cta = header.locator('a[href="#lista"]:visible').first();
  const menu = header.locator('nav:visible').first();
  const box = async (locator: ReturnType<Page['locator']>): Promise<Box> => {
    const value = await locator.boundingBox();
    expect(value, 'elemento do cabeçalho sem caixa visível').not.toBeNull();
    return value as Box;
  };
  const ctaBackground = await cta.evaluate((element) => getComputedStyle(element).backgroundColor);
  return { header: await box(header), logo: await box(logo), menu: await box(menu), cta: await box(cta), ctaBackground };
}

test('cabeçalho idêntico nas 4 páginas da landing (1440, 1024 e 390 px)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Medição feita só no Chromium de desktop, com as larguras definidas aqui.');
  test.setTimeout(120_000); // um teste só (e não um por largura) para não sobrecarregar o servidor com os demais testes em paralelo

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    const results = [] as Array<{ route: string } & Awaited<ReturnType<typeof measure>>>;
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.locator('header#topo').waitFor();
      await page.waitForFunction(() => Array.from(document.querySelectorAll('header#topo img')).every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0));
      await page.evaluate(() => document.fonts.ready);
      results.push({ route, ...(await measure(page)) });
    }

    const [base, ...others] = results;
    for (const other of others) {
      for (const part of ['header', 'logo', 'menu', 'cta'] as const) {
        for (const key of ['x', 'y', 'width', 'height'] as const) {
          const delta = Math.abs(other[part][key] - base[part][key]);
          expect(delta, `${viewport.width}px: ${part}.${key} difere entre ${base.route} e ${other.route} (${base[part][key]} vs ${other[part][key]})`).toBeLessThanOrEqual(TOLERANCE);
        }
      }
      // O botão fica azul de marca em todas as páginas.
      expect(other.ctaBackground, `${viewport.width}px: cor do botão em ${other.route}`).toBe(base.ctaBackground);
    }
  }
});
