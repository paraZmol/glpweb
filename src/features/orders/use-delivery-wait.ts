import { useEffect, useState } from 'react';
import { deliveryWaitSecondsLeft, deliveryWaitStart } from '../../domain/orders/delivery-wait';

const SECOND_MS = 1000;

export type DeliveryWait = {
  /** Seconds still to wait; 0 once "Entregado" may be pressed. */
  secondsLeft: number;
  /** The wait ran out while this screen was open: worth saying once, never on arrival. */
  hasOpened: boolean;
};

const startMsOf = (arrivedAt: Date | null, seenAt: Date, refusedAt: Date | null) =>
  deliveryWaitStart(arrivedAt, seenAt, refusedAt)?.getTime() ?? null;

const leftAt = (startMs: number | null) =>
  deliveryWaitSecondsLeft(startMs === null ? null : new Date(startMs), new Date());

/**
 * Seconds still to wait before the order that arrived at `arrivedAt` may be marked delivered
 * (PLAN 5.4), renewed every second until it reaches 0. Computed from the stored arrival, so a
 * reload of the page picks the countdown up where it was; never more than the 30 s, also with a
 * device clock behind the server's. `refusedAt` starts it again from a `tooSoon` refusal (a
 * device clock ahead of the server's), as `usePauseWait` does.
 */
export function useDeliveryWait(
  arrivedAt: Date | null,
  refusedAt: Date | null = null,
): DeliveryWait {
  // The moment this screen first saw the order, by the device's clock.
  const [seenAt] = useState(() => new Date());
  const startMs = startMsOf(arrivedAt, seenAt, refusedAt);
  const [secondsLeft, setSecondsLeft] = useState(() => leftAt(startMs));
  const [hasOpened, setHasOpened] = useState(false);
  useEffect(() => {
    const tick = () => setSecondsLeft(leftAt(startMs));
    tick();
    if (leftAt(startMs) === 0) return undefined;
    const timer = setInterval(() => {
      tick();
      if (leftAt(startMs) > 0) return;
      clearInterval(timer);
      setHasOpened(true);
    }, SECOND_MS);
    return () => clearInterval(timer);
  }, [startMs]);
  return { secondsLeft, hasOpened };
}
