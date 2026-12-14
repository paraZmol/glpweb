import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { OrderNotRatedError } from '@/domain/orders/errors';
import type { Order } from '@/domain/orders/order';
import type { DeliveryRating } from '@/domain/orders/rating';
import { describeOrderError } from '@/features/orders/order-messages';
import {
  RATE_HINT,
  RATE_QUESTION,
  RATED_PRIVATE,
  RATED_THANKS,
  RATING_NOTICE,
  RATING_UNKNOWN,
} from '@/features/orders/order-copy';
import { rateOrderDelivery, useOrderRating } from '@/features/orders/ratings';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { RatingStars } from './rating-stars';

type RateOrderProps = {
  distributorId: string;
  distributorName: string;
  order: Order;
  uid: string;
};

/**
 * The rating of the delivery of a delivered order (PLAN 4.6, user 2026-12-13): how the person who
 * brought the gas behaved, once, 1 to 5, kept apart from the order. Reads whether it was given.
 */
export function RateOrder({ distributorId, distributorName, order, uid }: RateOrderProps) {
  const rating = useOrderRating(distributorId, order.id);
  if (rating.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{RATING_UNKNOWN}</p>
        <Button variant="line" size="sm" onClick={rating.reload}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (rating.status !== 'ready') {
    return (
      <LoadingRegion label="Cargando la calificación" className="flex flex-col gap-2">
        <Bone className="h-6 w-64" />
        <Bone className="h-11 w-60" />
      </LoadingRegion>
    );
  }
  return (
    <RatingStep
      distributorId={distributorId}
      distributorName={distributorName}
      order={order}
      uid={uid}
      rating={rating.data}
      onRated={rating.reload}
    />
  );
}

type RatingStepProps = RateOrderProps & {
  /** The rating given, or null while there is none. */
  rating: DeliveryRating | null;
  onRated: () => void;
};

/**
 * Asks for the rating, or thanks for it once given. Says whom it is about, who reads it, that the
 * person who delivered does not, and that it cannot be changed (§5).
 */
export function RatingStep({
  distributorId,
  distributorName,
  order,
  uid,
  rating,
  onRated,
}: RatingStepProps) {
  const [stars, setStars] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  if (rating !== null) {
    return (
      <div className="flex flex-col gap-2">
        <RatingStars value={rating.score} />
        <p role="status" className="font-semibold">
          {RATED_THANKS}
        </p>
        <p className="text-sm text-muted-foreground">{RATED_PRIVATE}</p>
      </div>
    );
  }
  const send = () =>
    void run(async () => {
      setFailure(null);
      try {
        await rateOrderDelivery(distributorId, order, { uid, role: 'customer' }, stars);
        toast.success(RATED_THANKS);
        onRated();
      } catch (error) {
        // Already given (from another tab): show it. Any other refusal stays on screen: reading
        // again would take this step, and the reason, away.
        if (error instanceof OrderNotRatedError && error.reason === 'alreadyRated') onRated();
        else setFailure(describeOrderError(error));
      }
    });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-lg font-bold">{RATE_QUESTION}</p>
        <p className="text-sm">{RATE_HINT}</p>
      </div>
      <RatingStars value={stars} onPick={setStars} />
      {failure && <InlineAlert tone="error">{failure}</InlineAlert>}
      <p className="text-sm text-muted-foreground">{RATING_NOTICE(distributorName)}</p>
      <Button
        variant="ink"
        className="scroll-mb-[calc(var(--bottom-nav-height)+1rem)] self-start"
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
