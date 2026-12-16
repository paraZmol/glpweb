import { Star } from 'lucide-react';
import { type KeyboardEvent, useRef } from 'react';
import { RATING_MAX, RATING_MIN } from '@/domain/orders/constants';
import { GLYPH_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

const STARS = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i);

/**
 * The star a key of the radiogroup pattern (WAI-ARIA) moves to from `current`: arrows step and
 * wrap, Home and End go to the ends. Null for any other key. With none picked yet (0), forward
 * keys start at the first star and backward ones at the last.
 */
export function starAfterKey(key: string, current: number): number | null {
  const count = RATING_MAX - RATING_MIN + 1;
  const index = current - RATING_MIN;
  if (key === 'Home') return RATING_MIN;
  if (key === 'End') return RATING_MAX;
  if (key === 'ArrowRight' || key === 'ArrowDown') {
    return current < RATING_MIN ? RATING_MIN : RATING_MIN + ((index + 1) % count);
  }
  if (key === 'ArrowLeft' || key === 'ArrowUp') {
    return current < RATING_MIN ? RATING_MAX : RATING_MIN + ((index - 1 + count) % count);
  }
  return null;
}

type RatingStarsProps = {
  value: number;
  /** Lets the person pick a score; without it the stars only show `value`. */
  onPick?: (stars: number) => void;
  /** Smaller stars, for a row of a list. */
  compact?: boolean;
};

/** One to five stars: a radio group to pick a score, or a picture of a score given. */
export function RatingStars({ value, onPick, compact = false }: RatingStarsProps) {
  const group = useRef<HTMLDivElement>(null);
  // Roving tabindex: one stop in the group, the picked star or the first while none is picked.
  const stop = value >= RATING_MIN ? value : RATING_MIN;
  const onKeyDown = (event: KeyboardEvent) => {
    const next = starAfterKey(event.key, value);
    if (next === null || !onPick) return;
    event.preventDefault();
    onPick(next);
    group.current?.querySelector<HTMLElement>(`[data-stars="${next}"]`)?.focus();
  };
  return (
    <div
      ref={group}
      onKeyDown={onKeyDown}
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
            tabIndex={stars === stop ? 0 : -1}
            data-stars={stars}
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
