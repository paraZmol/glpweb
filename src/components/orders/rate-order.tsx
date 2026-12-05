import { Star } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { RATING_MAX, RATING_MIN } from '@/domain/orders/constants';
import type { Order } from '@/domain/orders/order';
import { describeOrderError } from '@/features/orders/order-messages';
import { rateOrder } from '@/features/orders/order-actions';
import { RATED_THANKS, RATING_NOTICE, rateQuestion } from '@/features/orders/order-copy';
import { GLYPH_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';

const STARS = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i);

function Stars({ value, onPick }: { value: number; onPick?: (stars: number) => void }) {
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
              'size-8',
              stars <= value ? 'fill-current text-primary-text' : 'text-border',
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
            className="press-stepper grid size-11 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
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

type RateOrderProps = {
  distributorId: string;
  distributorName: string;
  order: Order;
  uid: string;
  onRated: () => void;
};

/** Rating of a delivered order: once, 1 to 5, and it is said it cannot be changed (§5). */
export function RateOrder({ distributorId, distributorName, order, uid, onRated }: RateOrderProps) {
  const [stars, setStars] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  if (order.rating !== null) {
    return (
      <div className="flex flex-col gap-2">
        <Stars value={order.rating} />
        <p role="status" className="font-semibold">
          {RATED_THANKS}
        </p>
      </div>
    );
  }
  const send = () =>
    void run(async () => {
      setFailure(null);
      try {
        await rateOrder(distributorId, order, { uid, role: 'customer' }, stars);
        toast.success(RATED_THANKS);
      } catch (error) {
        setFailure(describeOrderError(error));
      } finally {
        onRated();
      }
    });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg font-bold">{rateQuestion(distributorName)}</p>
      <Stars value={stars} onPick={setStars} />
      {failure && <InlineAlert tone="error">{failure}</InlineAlert>}
      <p className="text-sm text-muted-foreground">{RATING_NOTICE(distributorName)}</p>
      <Button
        variant="ink"
        className="self-start"
        disabled={stars === 0 || !isOnline}
        loading={isRunning}
        loadingLabel="Enviando…"
        onClick={send}
      >
        Enviar calificación
      </Button>
    </div>
  );
}
