/**
 * Formato dos banners de anúncio, em um único lugar (telas e envio usam estes valores).
 *  - FEED: 4:3 (card no feed da comunidade)
 *  - HOME: 16:7 (carrossel da Home)
 * Banner "ambos" (BOTH) tem uma só imagem: ela é enquadrada para um formato e aparece inteira (contain) no outro.
 */
export type BannerPlacementKey = 'HOME' | 'FEED';

export const BANNER_ASPECT: Record<BannerPlacementKey, number> = { FEED: 4 / 3, HOME: 16 / 7 };

/** Largura mínima do card de banner, em px (Home e feed). Em telas menores o card usa a largura disponível. */
export const BANNER_MIN_WIDTH_PX = 280;

/** Diferença relativa aceita entre a proporção da imagem e a do card para usar cover (recorta no máximo ~8%). */
export const BANNER_COVER_TOLERANCE = 0.08;

/** true: dá para preencher o card (cover) sem cortar relevante; false: mostrar inteira (contain). */
export const bannerFitsCover = (imageWidth: number, imageHeight: number, target: number) => {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return false;
  const ratio = imageWidth / imageHeight;
  return Math.abs(ratio - target) / target <= BANNER_COVER_TOLERANCE;
};
