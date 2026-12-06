'use client';

import { useLanguage } from '@/components/i18n/LanguageProvider';

export type Leftovers = { images: string[] };

export const hasLeftovers = (leftovers: Leftovers) => leftovers.images.length > 0;

/** O que não pôde ser limpo fora do banco depois da exclusão. */
export function PurgeLeftovers({ leftovers }: { leftovers: Leftovers }) {
  const { tx } = useLanguage();
  const blocks = [
    { title: tx('Estas imagens continuam no serviço de imagens: apague por lá, se quiser.'), items: leftovers.images },
  ];
  return (
    <>
      {blocks.filter((block) => block.items.length).map((block) => (
        <div key={block.title} className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">{block.title} ({block.items.length})</p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto break-all font-mono text-xs">{block.items.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      ))}
    </>
  );
}
