import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { GLYPH_STROKE } from '@/lib/icons';
import { DURATION, EASE } from '@/lib/motion';

const CHECK_PX = 28;

/** The check that draws itself once (motion-system §5); with reduced motion it is just there. */
function DrawnCheck() {
  const isReduced = useReducedMotion() ?? false;
  return (
    <span
      aria-hidden="true"
      className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
    >
      <svg width={CHECK_PX} height={CHECK_PX} viewBox="0 0 24 24" fill="none">
        <m.path
          d="M5 12.5l4.5 4.5L19 7.5"
          stroke="currentColor"
          strokeWidth={GLYPH_STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={isReduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: DURATION.slow, ease: EASE.out }}
        />
      </svg>
    </span>
  );
}

type OrderBannerProps = {
  /** Just placed: the one celebration of the flow. */
  isNew: boolean;
  headline: string;
  detail?: string;
};

/** The headline of an order: what happened to it, in one phrase. */
export function OrderBanner({ isNew, headline, detail }: OrderBannerProps) {
  return (
    <div className="flex items-center gap-4">
      {isNew && <DrawnCheck />}
      <div>
        <h1 className="text-[2.125rem] leading-tight font-extrabold text-balance lg:text-5xl">
          {isNew ? 'Pedido enviado.' : `${headline}.`}
        </h1>
        {(isNew || detail) && (
          <p role="status" className="mt-1 text-lg text-muted-foreground">
            {isNew ? `${headline}. ${detail ?? ''}` : detail}
          </p>
        )}
      </div>
    </div>
  );
}
