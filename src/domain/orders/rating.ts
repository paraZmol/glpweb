import { RATING_MAX, RATING_MIN } from './constants';
import type { Order } from './order';
import type { OrderActor, OrderActorRole } from './transitions';

// The rating of a delivery (PLAN §11, user's decision of 2026-12-13): how the person who brought
// the gas behaved, scored by the order's customer. It lives apart from the order, in
// `/distributors/{d}/ratings/{orderId}`, because the driver keeps reading its delivered orders
// and saw who it delivered to: the driver never reads a rating, nor who gave it.

/**
 * `/distributors/{d}/ratings/{orderId}`: written once by the order's customer, never changed.
 * The id is the order's, so there is one rating per order and finding it costs no query.
 */
export interface DeliveryRating {
  orderId: string;
  /** Who gave it: the order's customer. */
  customerUid: string;
  /** The driver who delivered the order (its `driverUid` when it was delivered). */
  driverUid: string;
  /** 1–5, whole. */
  score: number;
  createdAt: Date;
}

/** Who reads every rating of the distributor, besides the customer who gave each one. */
export const RATING_READER_ROLES = [
  'owner',
  'dispatcher',
] as const satisfies readonly OrderActorRole[];

/** Ratings of one page of the office's list; the rules cap 50. */
export const RATINGS_QUERY_LIMIT = 30;

export type RatingRefusal =
  'notAllowed' | 'notDelivered' | 'noDriver' | 'alreadyRated' | 'invalidRating';

export function isValidScore(score: number): boolean {
  return Number.isInteger(score) && score >= RATING_MIN && score <= RATING_MAX;
}

/**
 * Why the actor cannot rate the delivery of the order, or null (glp-domain §6.9): only its
 * customer, only once it is delivered by a driver, only once, a whole number from 1 to 5. A driver
 * that ordered from its own account and brought the gas itself does not rate itself.
 * `alreadyRated` says whether its rating exists. The same conditions as the rule of `ratings`.
 */
export function ratingRefusal(
  order: Pick<Order, 'status' | 'customerUid' | 'driverUid'>,
  alreadyRated: boolean,
  actor: OrderActor,
  score: number,
): RatingRefusal | null {
  const isItsCustomer = actor.role === 'customer' && order.customerUid === actor.uid;
  if (!isItsCustomer) return 'notAllowed';
  if (order.status !== 'delivered') return 'notDelivered';
  if (order.driverUid === null) return 'noDriver';
  if (order.driverUid === actor.uid) return 'notAllowed';
  if (alreadyRated) return 'alreadyRated';
  return isValidScore(score) ? null : 'invalidRating';
}

/**
 * The rating as written: the order's customer and driver, the score. The repository adds the
 * server's time. Only for an order `ratingRefusal` let through.
 */
export function newRating(
  order: Pick<Order, 'customerUid' | 'driverUid'>,
  score: number,
): Omit<DeliveryRating, 'orderId' | 'createdAt'> {
  if (order.customerUid === null || order.driverUid === null) {
    throw new Error('Only a delivered app order carries a rating');
  }
  return { customerUid: order.customerUid, driverUid: order.driverUid, score };
}

/**
 * Whether the actor may read the rating: the customer who gave it, the owner and the dispatcher.
 * Never the driver it is about, nor any other driver (retaliation risk, PLAN §9); nor whoever made
 * that delivery and is now the owner or the dispatcher (user, 2026-12-14).
 */
export function readsRating(
  rating: Pick<DeliveryRating, 'customerUid' | 'driverUid'>,
  actor: OrderActor,
): boolean {
  if (actor.uid === rating.driverUid) return false;
  if (actor.uid === rating.customerUid) return true;
  return (RATING_READER_ROLES as readonly OrderActorRole[]).includes(actor.role);
}
