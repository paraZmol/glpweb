import { doc } from 'firebase/firestore';
import type { OrderTracking } from '../domain/tracking/order-tracking';
import { orderTrackingConverter } from './tracking-converters';
import { db } from './firebase';
import { type Unsubscribe, watchDocuments } from './live';
import { paths } from './paths';

// The key of one order's tracking (PLAN 6.1, §11 2026-12-16): the driver writes it with the
// change to `onTheWay` (`changeOrderStatus` in orders-repo.ts); only the order's customer and
// that driver read it. The office never needs it: it sees every driver under /locations.

/**
 * Follows the tracking key of an order while it is on the road (`onTheWay`, `arrived`): the
 * customer's screen, to read `/orderTracking/{key}/{order.driverUid}`, and the driver's, to
 * publish there. The key is created once, when the driver sets out, and never changes.
 * `onChange(null)` while there is none (a phone order, an order not yet out): the customer may
 * open it before the driver sets out and the key arrives then. Anyone else gets
 * `PermissionDeniedError`. Cost: 1 read when it starts and 1 per change; the rules add 1 while
 * the key does not exist yet, none afterwards.
 */
export function watchOrderTrackingKey(
  d: string,
  orderId: string,
  onChange: (tracking: OrderTracking | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const trackingRef = doc(db, paths.orderTracking(d, orderId)).withConverter(
    orderTrackingConverter,
  );
  return watchDocuments(
    [trackingRef] as const,
    ([snapshot]) => onChange(snapshot.data() ?? null),
    onError,
    { serverOnly: true },
  );
}
