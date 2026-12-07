import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BANNER_ASPECT, BANNER_COVER_TOLERANCE, BANNER_MIN_WIDTH_PX, bannerFitsCover } from '@/lib/banner-format';

describe('formato dos banners (cover só perto da proporção, senão contain)', () => {
  test('formatos oficiais e largura mínima', () => {
    assert.equal(BANNER_ASPECT.FEED, 4 / 3);
    assert.equal(BANNER_ASPECT.HOME, 16 / 7);
    assert.equal(BANNER_MIN_WIDTH_PX, 280);
    assert.equal(BANNER_COVER_TOLERANCE, 0.08);
  });

  test('imagem exatamente no formato (ou até ~8% de diferença) preenche o card', () => {
    assert.equal(bannerFitsCover(1600, 1200, BANNER_ASPECT.FEED), true);
    assert.equal(bannerFitsCover(1600, 700, BANNER_ASPECT.HOME), true);
    assert.equal(bannerFitsCover(1600 * 1.07, 1200, BANNER_ASPECT.FEED), true);
    assert.equal(bannerFitsCover(1600 * 1.09, 1200, BANNER_ASPECT.FEED), false);
  });

  test('caso do anunciante: imagem 2:1 no card da Home (16:7) cabe; no feed (4:3) aparece inteira', () => {
    assert.equal(bannerFitsCover(2000, 1000, BANNER_ASPECT.HOME), false, '2:1 contra 2,29:1 está ~12,5% fora');
    assert.equal(bannerFitsCover(2000, 1000, BANNER_ASPECT.FEED), false);
    assert.equal(bannerFitsCover(1600, 1200, BANNER_ASPECT.HOME), false, 'banner antigo 4:3 na Home: inteiro, não cortado');
  });

  test('dimensão inválida nunca vira cover', () => {
    assert.equal(bannerFitsCover(0, 100, 1), false);
    assert.equal(bannerFitsCover(100, 0, 1), false);
    assert.equal(bannerFitsCover(Number.NaN, 100, 1), false);
  });
});
