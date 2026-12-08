import React from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type StarRatingProps = {
  average: number;
  count: number;
  viewerRating?: number | null;
  interactive?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onRate?: (stars: number) => void;
  /** Quando as estrelas nao sao clicaveis, clicar nelas chama isto (ex.: mostrar aviso). */
  onBlockedClick?: () => void;
  /** Sem avaliações: `invite` troca as estrelas vazias pelo convite "Seja o primeiro a avaliar". */
  emptyMode?: 'stars' | 'invite';
  /** `inline`: texto da avaliação e estrelas na mesma linha (texto à frente das estrelas). */
  layout?: 'stack' | 'inline';
};

const StarRating: React.FC<StarRatingProps> = ({
  average,
  count,
  viewerRating = null,
  interactive = false,
  disabled = false,
  compact = false,
  onRate,
  onBlockedClick,
  emptyMode = 'stars',
  layout = 'stack',
}) => {
  const { tx } = useLanguage();
  const displayValue = viewerRating ?? average;
  const filledStars = Math.round(displayValue);

  const summary = (
    <p className={`${compact ? 'text-[11px]' : 'text-sm'} font-medium text-slate-500`}>
      {count > 0 ? `${average.toFixed(1)} (${count} ${tx(count === 1 ? 'avaliação' : 'avaliações')})` : layout === 'inline' ? tx('Seja o primeiro a avaliar') : tx('Sem avaliações ainda')}
    </p>
  );

  if (emptyMode === 'invite' && count === 0 && viewerRating == null && !interactive) {
    return (
      <p className={`${compact ? 'text-caption' : 'text-sm'} flex items-center gap-1 font-medium text-slate-500`}>
        <Star size={compact ? 14 : 18} className="text-amber-500" aria-hidden="true" />
        {tx('Seja o primeiro a avaliar')}
      </p>
    );
  }

  return (
    <div className={layout === 'inline' ? 'flex flex-wrap items-center gap-x-3 gap-y-1' : compact ? 'space-y-1' : 'space-y-2'}>
      {layout === 'inline' ? summary : null}
      <div
        className={`flex items-center gap-1 ${!interactive && onBlockedClick ? 'cursor-pointer' : ''}`}
        {...(!interactive && onBlockedClick
          ? {
              onClick: onBlockedClick,
              role: 'button',
              tabIndex: 0,
              'aria-label': 'Avaliar',
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onBlockedClick();
                }
              },
            }
          : {})}
      >
        {Array.from({ length: 5 }).map((_, index) => {
          const starValue = index + 1;
          const filled = starValue <= filledStars;

          if (interactive) {
            return (
              <button
                key={starValue}
                type="button"
                disabled={disabled}
                onClick={() => onRate?.(starValue)}
                className="rounded-full p-1 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
                aria-label={`Avaliar com ${starValue} estrela${starValue > 1 ? 's' : ''}`}
              >
                <Star size={compact ? 14 : 18} className="text-amber-400" fill={filled ? 'currentColor' : 'none'} />
              </button>
            );
          }

          return (
            <Star
              key={starValue}
              size={compact ? 14 : 18}
              className="text-amber-400"
              fill={filled ? 'currentColor' : 'none'}
            />
          );
        })}
      </div>
      {layout === 'inline' ? null : summary}
    </div>
  );
};

export default StarRating;
