import type { GeoPoint } from '../geo/distance';
import type { OrderLine } from './lines';
import type { Payment } from './payment';
import type { Cancellation } from './reasons';
import type { OrderStatus } from './status';

/** Where the order came from: the customer in the app, or the office taking a call. */
export const ORDER_ORIGINS = ['app', 'phone'] as const;
export type OrderOrigin = (typeof ORDER_ORIGINS)[number];

/**
 * `/distributors/{d}/orders/{id}` (PLAN §5.4). Lines, currency and total are frozen at creation
 * (glp-domain §6.4); each status change writes its timestamp and an entry of the log
 * (`/history`). A phone order may have no customer account: then `customerUid` is null and only
 * the name and phone the office typed identify the customer. Name, phone, address and pin live
 * apart, in its `OrderContact` (`contact.ts`, user 2026-11-22 (d)): the order is what a driver
 * on an approved shift may read before accepting it.
 */
export interface Order {
  id: string;
  status: OrderStatus;
  origin: OrderOrigin;
  customerUid: string | null;
  /**
   * The centre of the ~1 km zone of the address (`zoneOf`): all a driver knows of where it goes
   * before the order is its own.
   */
  zone: GeoPoint;
  lines: OrderLine[];
  /** The distributor's currency; every price of the order is in it. */
  currency: string;
  totalCents: number;
  /**
   * A phone order the office took outside the coverage circle ("Fuera de tu zona"). False when
   * the document has no such field.
   */
  outsideCoverage: boolean;
  /** Minutes promised when the order was made, to measure punctuality (`promisedMinutesFor`). */
  promisedMinutes: number;
  /** The driver carrying it; null while `pending` and after the office takes it back. */
  driverUid: string | null;
  /**
   * The driver's shift the order went out with (PLAN 4.5): set with `driverUid`, back to null
   * when the office takes the driver off. Null in orders written before the field.
   */
  shiftId: string | null;
  /** Whoever created it: the customer, or the member of the office who took the call. */
  createdBy: string;
  createdAt: Date;
  assignedAt: Date | null;
  onTheWayAt: Date | null;
  arrivedAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  /** Set when it is delivered, never before (glp-domain §6.3). */
  payment: Payment | null;
  /** Set when it is cancelled. Its note, if any, is in the log entry, never here. */
  cancellation: Cancellation | null;
  // No rating: the rating of the delivery lives apart (`DeliveryRating` in rating.ts, user
  // 2026-12-13), so a driver who reads its delivered orders never reads it. An order written
  // before then may still hold a `rating` field: it is not read.
}
