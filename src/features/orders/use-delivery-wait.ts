import { useEffect, useState } from 'react';
import { deliveryWaitSecondsLeft } from '../../domain/orders/delivery-wait';

const SECOND_MS = 1000;

/**
 * Seconds still to wait before the order that arrived at `arrivedAt` may be marked delivered
 * (PLAN 5.4), renewed every second until it reaches 0. Computed from the stored arrival, so a
 * reload of the page picks the countdown up where it was.
 */
export function useDeliveryWait(arrivedAt: Date | null): number {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    deliveryWaitSecondsLeft(arrivedAt, new Date()),
  );
  const arrivedMs = arrivedAt?.getTime() ?? null;
  useEffect(() => {
    const arrival = arrivedMs === null ? null : new Date(arrivedMs);
    const tick = () => setSecondsLeft(deliveryWaitSecondsLeft(arrival, new Date()));
    tick();
    if (deliveryWaitSecondsLeft(arrival, new Date()) === 0) return undefined;
    const timer = setInterval(() => {
      tick();
      if (deliveryWaitSecondsLeft(arrival, new Date()) === 0) clearInterval(timer);
    }, SECOND_MS);
    return () => clearInterval(timer);
  }, [arrivedMs]);
  return secondsLeft;
}
