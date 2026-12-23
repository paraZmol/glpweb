// The driver at the door of a phone order (PLAN 4.9; security-auditor and legal-compliance,
// 2026-12-21): it reads the card of that phone and moves its point, never anything else.
// firebase/firestore.rules (`customers`, carriesThisPhone and savesDoorPoint) holds the same.
import { type GeoPoint, isValidGeoPoint } from '../geo/distance';
import type { Order } from '../orders/order';
import { isWithDriver } from '../orders/status';
import { DomainError } from '../tenancy/errors';
import { type MemberRole, OFFICE_ROLES } from '../tenancy/types';
import type { CustomerCard } from './customer-book';

/** The order a driver carries now, with the phone of its contact. */
export interface CarriedOrder {
  order: Pick<Order, 'driverUid' | 'status' | 'origin'>;
  contactPhone: string;
}

/**
 * Seconds a driver waits before saving the point of a card again (the rules repeat it): one
 * reading of the GPS per tap, not a burst of writes.
 */
export const DOOR_POINT_WAIT_SECONDS = 30;
const MS_PER_SECOND = 1000;

/**
 * How wide a reading of the GPS may be to become the point of a door (field-tester, PLAN §11
 * 2026-12-22): up to `GOOD` metres it is saved; up to `MAX` the driver is asked first; wider, it
 * is not saved (a bad reading must not replace a good point).
 */
export const DOOR_POINT_GOOD_ACCURACY_METERS = 30;
export const DOOR_POINT_MAX_ACCURACY_METERS = 100;

export type DoorReadingQuality = 'good' | 'doubtful' | 'unusable';

/** What to do with a reading `accuracyMeters` wide. A browser that does not say is trusted. */
export function doorReadingQuality(accuracyMeters: number | null): DoorReadingQuality {
  if (accuracyMeters === null || accuracyMeters <= DOOR_POINT_GOOD_ACCURACY_METERS) return 'good';
  return accuracyMeters <= DOOR_POINT_MAX_ACCURACY_METERS ? 'doubtful' : 'unusable';
}

/**
 * Only a phone order leads to a card: the office took that phone from whoever called. In an app
 * order the customer typed it, and could type someone else's (security review, 2026-12-21).
 */
const leadsToCard = (carried: CarriedOrder, driverUid: string, phone: string): boolean =>
  carried.order.driverUid === driverUid &&
  carried.order.origin === 'phone' &&
  carried.contactPhone === phone;

/**
 * Whether `viewer` may read the card of `phone` (the rules repeat it): the office always, a
 * driver only while the phone order it carries (`WITH_DRIVER`) is for that phone; nobody else.
 * Also what tells the driver's screen whether to offer "Cómo llegar al punto guardado".
 */
export function readsCustomerCard(
  viewer: { uid: string; role: MemberRole },
  phone: string,
  carried: CarriedOrder | null,
): boolean {
  if ((OFFICE_ROLES as readonly MemberRole[]).includes(viewer.role)) return true;
  return (
    carried !== null &&
    viewer.role === 'driver' &&
    isWithDriver(carried.order.status) &&
    leadsToCard(carried, viewer.uid, phone)
  );
}

export type DoorPointRefusal =
  | 'notAllowed'
  | 'readOnly'
  | 'notYourOrder'
  /** An order from the app: no card, no button (its customer typed the phone). */
  | 'appOrder'
  | 'notArrived'
  | 'otherPhone'
  /** That phone has no card: the person never said yes to the book, so no button. */
  | 'noCard'
  /** The card got a point less than `DOOR_POINT_WAIT_SECONDS` ago. */
  | 'tooSoon'
  | 'invalidPoint';

export interface DoorPointAttempt {
  driverUid: string;
  role: MemberRole;
  writable: boolean;
  /** The order its shift names now (`currentOrderId`), or null when it carries none. */
  carried: CarriedOrder | null;
  phone: string;
  point: GeoPoint;
  /** The card of that phone as read (`useCustomerCard`), or null when there is none. */
  card: Pick<CustomerCard, 'pointAt'> | null;
  now: Date;
}

/** When the driver may save the point of a card that got one at `storedPointAt`. */
export function doorPointReadyAt(storedPointAt: Date | null): Date | null {
  return (
    storedPointAt && new Date(storedPointAt.getTime() + DOOR_POINT_WAIT_SECONDS * MS_PER_SECOND)
  );
}

/**
 * Why the driver cannot save `point` as the door of `phone`, or null. Only at the door: the
 * phone order it carries is its own, in `arrived`, for that phone, the card exists and its
 * previous point is more than `DOOR_POINT_WAIT_SECONDS` old. With `appOrder` or `noCard` the
 * screen shows no button at all.
 */
export function doorPointRefusal(attempt: DoorPointAttempt): DoorPointRefusal | null {
  const { carried } = attempt;
  if (attempt.role !== 'driver') return 'notAllowed';
  if (!attempt.writable) return 'readOnly';
  if (carried === null || carried.order.driverUid !== attempt.driverUid) return 'notYourOrder';
  if (carried.order.origin !== 'phone') return 'appOrder';
  if (carried.order.status !== 'arrived') return 'notArrived';
  if (carried.contactPhone !== attempt.phone) return 'otherPhone';
  if (attempt.card === null) return 'noCard';
  const readyAt = doorPointReadyAt(attempt.card.pointAt);
  if (readyAt && attempt.now <= readyAt) return 'tooSoon';
  return isValidGeoPoint(attempt.point) ? null : 'invalidPoint';
}

export class DoorPointError extends DomainError {
  /**
   * `lastPointAt`: with `tooSoon` from the server, when the stored point was saved (another tab or
   * device may have saved it after this screen read the card), so the wait is told right.
   */
  constructor(
    readonly reason: DoorPointRefusal,
    readonly lastPointAt: Date | null = null,
  ) {
    super(`The point at the door cannot be saved: ${reason}`);
  }
}
