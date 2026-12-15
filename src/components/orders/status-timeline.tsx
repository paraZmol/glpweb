import { Check } from 'lucide-react';
import type { Order } from '@/domain/orders/order';
import { STATUS_TIMESTAMP } from '@/domain/orders/status';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { STATUS_COPY } from '@/features/orders/order-copy';
import { formatTime } from '@/lib/format-date';
import { GLYPH_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

/** The way an order goes when nothing goes wrong, in order. */
const STEPS = ['pending', 'assigned', 'onTheWay', 'arrived', 'delivered'] as const;
type Step = (typeof STEPS)[number];

function reachedAt(order: Order, step: Step): Date | null {
  if (step === 'pending') return order.createdAt;
  return order[STATUS_TIMESTAMP[step]];
}

/**
 * Where the order is, said by shape and by words: a filled circle with a check for each step
 * done, a ring with a solid dot for the one it is in (`aria-current`), an empty one for what is left. The hour
 * each step happened comes from the order's own timestamps.
 */
export function StatusTimeline({ order }: { order: Order }) {
  const current = STEPS.indexOf(order.status as Step);
  return (
    <ol aria-label="Avance del pedido" className="flex flex-col">
      {STEPS.map((step, index) => {
        const isDone = index < current || (index === current && step === 'delivered');
        const isHere = index === current && !isDone;
        const at = reachedAt(order, step);
        return (
          <li
            key={step}
            aria-current={isHere ? 'step' : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {index < STEPS.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-7 left-3 h-[calc(100%-1.5rem)] w-0.5 -translate-x-1/2 rounded-full',
                  isDone ? 'bg-primary' : 'bg-border',
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative grid size-6 shrink-0 place-items-center rounded-full',
                isDone && 'bg-primary text-primary-foreground',
                isHere && 'bg-card inset-ring-[3px] inset-ring-foreground',
                !isDone && !isHere && 'bg-card inset-ring-2 inset-ring-border',
              )}
            >
              {isDone && <Check className="size-3.5" strokeWidth={GLYPH_STROKE} />}
              {isHere && <span className="size-2.5 rounded-full bg-foreground" />}
            </span>
            <p className={cn('flex-1', isHere ? 'font-bold' : !isDone && 'text-muted-foreground')}>
              {STATUS_COPY[step].step}
              {isHere && <span className="sr-only"> (ahora)</span>}
            </p>
            {at && (
              <p className="text-sm text-muted-foreground tabular-nums">
                {formatTime(at, DEFAULT_TIMEZONE)}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
