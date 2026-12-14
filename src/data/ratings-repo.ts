import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { OrderNotRatedError } from '../domain/orders/errors';
import {
  type DeliveryRating,
  newRating,
  ratingRefusal,
  RATINGS_QUERY_LIMIT,
} from '../domain/orders/rating';
import type { OrderActor } from '../domain/orders/transitions';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { deliveryRatingConverter, orderConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { paths } from './paths';

// The rating of a delivery (PLAN 4.6, §11 user's decision of 2026-12-13): how the driver who
// brought the gas behaved, written once by the order's customer in `ratings/{orderId}`, apart
// from the order. Read by that customer, the owner and the dispatcher; never by a driver (its
// reads are refused by the rules), nor by whoever made that delivery, whatever its role is now
// (user, 2026-12-14).

const ratingRef = (d: string, orderId: string) =>
  doc(db, paths.rating(d, orderId)).withConverter(deliveryRatingConverter);

/**
 * Its customer rates the delivery of a delivered order, once, from 1 to 5 (glp-domain §6.9),
 * naming the driver who delivered it. Also while the distributor is read-only. Throws
 * `OrderNotRatedError` with the domain's reason, `PermissionDeniedError` or `OfflineError`.
 * Cost: 2 reads (the order, the rating) and 1 write; the rules add 1 lookup for the read of a
 * rating not written yet and 1 for the write (get the order).
 */
export function rateDelivery(
  d: string,
  orderId: string,
  actor: OrderActor,
  score: number,
): Promise<void> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const stored = await tx.get(doc(db, paths.order(d, orderId)).withConverter(orderConverter));
      if (!stored.exists()) throw new PermissionDeniedError();
      const order = stored.data();
      const existing = await tx.get(ratingRef(d, orderId));
      const refusal = ratingRefusal(order, existing.exists(), actor, score);
      if (refusal) throw new OrderNotRatedError(refusal);
      tx.set(doc(db, paths.rating(d, orderId)), {
        ...newRating(order, score),
        createdAt: serverTimestamp(),
      });
    }),
  );
}

/**
 * The rating of one order, or null while it has none. The order's customer, the owner and the
 * dispatcher (a driver is refused: `PermissionDeniedError`). Cost: 1 read, +1 lookup by the
 * rules (the order, when the rating is not there; the member, for the staff).
 */
export function getRating(d: string, orderId: string): Promise<DeliveryRating | null> {
  return guarded(async () => {
    const found = await getDoc(ratingRef(d, orderId));
    return found.exists() ? found.data() : null;
  });
}

/**
 * The latest ratings of the distributor, newest first, up to `pageSize` (the rules cap 50),
 * without those of the deliveries `readerUid` made (the rules refuse a query that could bring
 * them). The owner and the dispatcher only. Cost: one read per rating (one when there is none),
 * plus 1 by the rules. Index: ratings (createdAt desc, driverUid desc).
 */
export function listLatestRatings(
  d: string,
  readerUid: string,
  pageSize = RATINGS_QUERY_LIMIT,
): Promise<DeliveryRating[]> {
  return guarded(async () => {
    const latest = query(
      collection(db, paths.ratings(d)).withConverter(deliveryRatingConverter),
      where('driverUid', '!=', readerUid),
      orderBy('createdAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(latest)).docs.map((rating) => rating.data());
  });
}
