'use client';

import { useEffect, useRef, useState } from 'react';
import { BANNER_ASPECT, bannerFitsCover, type BannerPlacementKey } from '@/lib/banner-format';
import { cn } from '@/lib/cn';

/**
 * Imagem de banner no formato da posição (FEED 4:3, HOME 16:7). Se a imagem tem proporção próxima da do card
 * ela preenche (cover); fora da tolerância aparece inteira (contain) sobre fundo neutro. Nunca estica nem corta.
 * `fit="cover"` força o preenchimento do card (a imagem é recortada se a proporção for diferente).
 */
export function BannerImage({ src, alt, placement, className, fit = 'auto' }: { src: string; alt: string; placement: BannerPlacementKey; className?: string; fit?: 'auto' | 'cover' }) {
  const target = BANNER_ASPECT[placement];
  const imgRef = useRef<HTMLImageElement | null>(null);
  // Antes de medir a imagem, contain: nada é cortado enquanto carrega.
  const [cover, setCover] = useState(false);
  const measure = () => {
    const img = imgRef.current;
    if (img?.naturalWidth) setCover(bannerFitsCover(img.naturalWidth, img.naturalHeight, target));
  };
  useEffect(() => {
    if (imgRef.current?.complete) measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, target]);
  return (
    <div className={cn('w-full overflow-hidden bg-bg', className)} style={{ aspectRatio: target }}>
      <img ref={imgRef} src={src} alt={alt} onLoad={measure} loading="lazy" decoding="async" className={cn('h-full w-full', fit === 'cover' || cover ? 'object-cover' : 'object-contain')} />
    </div>
  );
}
