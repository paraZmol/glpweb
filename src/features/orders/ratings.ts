import { getRating, listLatestRatings, rateDelivery } from '../../data/ratings-repo';
import { listStaff } from '../../data/staff-repo';
import type { Order } from '../../domain/orders/order';
import type { DeliveryRating } from '../../domain/orders/rating';
import type { OrderActor } from '../../domain/orders/transitions';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';

// The rating of a delivery (PLAN 4.6, user's decision of 2026-12-13): how the driver who brought
// the gas behaved. Apart from the order: its customer gives it once and reads it back; the owner
// and the dispatcher read every one; a driver never reads one (no hook here is for its screens).
// Errors: `OrderNotRatedError` (see order-messages.ts), `PermissionDeniedError`, `OfflineError`.

/** Its customer rates the delivery of a delivered order, once, 1–5, also while read-only. */
export function rateOrderDelivery(
  d: string,
  order: Order,
  actor: OrderActor,
  score: number,
): Promise<void> {
  return rateDelivery(d, order.id, actor, score);
}

/**
 * The rating the customer gave to the delivery of its order, or null while it has none. Only for
 * a delivered order of that customer: pass null otherwise (and while not known). Cost: 1 read,
 * +1 by the rules while there is none.
 */
export function useOrderRating(
  d: string | null,
  orderId: string | null,
): ReloadableResource<DeliveryRating | null> {
  const key = d && orderId && `rating:${d}:${orderId}`;
  return useAsyncResource(key, () => getRating(d ?? '', orderId ?? ''));
}

/** A rating on the office's list, with the name its driver has on the staff. */
export interface RatedDelivery {
  rating: DeliveryRating;
  /** Null when the driver is no longer on the staff list. */
  driverName: string | null;
}

/**
 * The latest ratings with the name of each driver, newest first, without those of the deliveries
 * `readerUid` made when it was a driver. The owner and the dispatcher.
 * Cost: one read per rating and per member of the staff, plus 1 by the rules per query.
 */
export async function listRatedDeliveries(d: string, readerUid: string): Promise<RatedDelivery[]> {
  const [ratings, staff] = await Promise.all([listLatestRatings(d, readerUid), listStaff(d)]);
  const names = new Map(staff.map((member) => [member.uid, member.displayName]));
  return ratings.map((rating) => ({ rating, driverName: names.get(rating.driverUid) ?? null }));
}

/**
 * The office's list of ratings. Not live: read when it opens and each time the person comes back
 * to the screen. Pass null while the distributor is not known.
 */
export function useRatedDeliveries(
  d: string | null,
  readerUid: string,
): ReloadableResource<RatedDelivery[]> {
  const key = d && `ratedDeliveries:${d}:${readerUid}`;
  const ratings = useAsyncResource(key, () => listRatedDeliveries(d ?? '', readerUid));
  useRefreshOnReturn(ratings.reload, key !== null);
  return ratings;
}
