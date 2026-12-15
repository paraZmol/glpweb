import { Star } from 'lucide-react';
import { RATING_MAX, RATING_MIN } from '@/domain/orders/constants';
import { GLYPH_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

const STARS = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i);

type RatingStarsProps = {
  value: number;
  /** Lets the person pick a score; without it the stars only show `value`. */
  onPick?: (stars: number) => void;
  /** Smaller stars, for a row of a list. */
  compact?: boolean;
};

/** One to five stars: a radio group to pick a score, or a picture of a score given. */
export function RatingStars({ value, onPick, compact = false }: RatingStarsProps) {
  return (
    <div
      role={onPick ? 'radiogroup' : 'img'}
      aria-label={onPick ? 'Calificación de 1 a 5 estrellas' : `${value} de 5 estrellas`}
      className="flex gap-1"
    >
      {STARS.map((stars) => {
        const icon = (
          <Star
            aria-hidden="true"
            className={cn(
              compact ? 'size-5' : 'size-8',
              stars <= value ? 'fill-current text-primary-text' : 'text-input',
            )}
            strokeWidth={GLYPH_STROKE}
          />
        );
        return onPick ? (
          <button
            key={stars}
            type="button"
            role="radio"
            aria-checked={stars === value}
            aria-label={`${stars} ${stars === 1 ? 'estrella' : 'estrellas'}`}
            onClick={() => onPick(stars)}
            className="press-stepper grid size-11 scroll-mb-[calc(var(--bottom-nav-height)+1rem)] place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
          >
            {icon}
          </button>
        ) : (
          <span key={stars}>{icon}</span>
        );
      })}
    </div>
  );
}
