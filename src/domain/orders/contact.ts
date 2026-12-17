import type { GeoPoint } from '../geo/distance';
import { haversineKm } from '../geo/distance';
import type { Order } from './order';
import { isWithDriver } from './status';
import type { OrderActor } from './transitions';

// Who an order is for, kept apart from the order (PLAN §11, user 2026-11-22 (d)): before a
// driver accepts, it sees the products, the zone and the promised time; the name, the phone, the
// exact address and the pin only while the order is with it. Firestore cannot hide fields, so
// this lives in `/distributors/{d}/orderContacts/{orderId}`, written in the same request as the
// order, and the security rules repeat `readsContact`.

export interface DeliveryAddress {
  point: GeoPoint;
  /** The address as people read it. */
  line: string;
  /** "Portón azul, timbre 2"; null when none. */
  reference: string | null;
}

/** What the form asks for: who receives the order and where. */
export interface ContactDetails {
  customerName: string;
  customerPhone: string;
  address: DeliveryAddress;
}

/** `/distributors/{d}/orderContacts/{orderId}`: never rewritten by the app. */
export interface OrderContact extends ContactDetails {
  orderId: string;
  /** A copy of the order's: its customer finds its contacts with it; null for a phone order. */
  customerUid: string | null;
  /** The order's `createdAt`: the same request wrote both. */
  createdAt: Date;
  /**
   * The key of the order's tracking in Realtime Database (PLAN 6.1, §11 2026-12-16): only app
   * orders have one, chosen at random when the order is made. Whoever reads this contact can
   * follow the driver carrying it. Null for phone orders and orders made before the tracking.
   */
  trackingKey: string | null;
}

/**
 * Side of a zone, in degrees: a hundredth, about 1.1 km. The rules repeat it (`isZoneOf`), and
 * the account scripts round to the same grid.
 */
export const ZONE_DEGREES = 0.01;
const CELLS_PER_DEGREE = 100;
const HALF_CELL = 0.5;

/**
 * The centre of the zone a point falls in: what a driver sees before the order is its own. The
 * cell is chosen with `Math.floor` (a fixed grid, the same for every order nearby), so the zone
 * says nothing finer than about a kilometre about where the customer lives.
 */
export function zoneOf(point: GeoPoint): GeoPoint {
  const centre = (degrees: number) =>
    (Math.floor(degrees * CELLS_PER_DEGREE) + HALF_CELL) / CELLS_PER_DEGREE;
  return { lat: centre(point.lat), lng: centre(point.lng) };
}

/**
 * About how far a zone lies from `from` (the plant, or the driver), in kilometres. The real
 * address may be up to ~0.8 km away from the centre of its zone.
 */
export function distanceToZoneKm(from: GeoPoint, zone: GeoPoint): number {
  return haversineKm(from, zone);
}

/**
 * Whether `viewer` may read the contact of `order` (the rules repeat it): its customer always,
 * the owner and the dispatcher always, a driver only while the order is with it (`WITH_DRIVER`).
 * A driver loses it the moment the order is delivered, cancelled, taken off it or given to
 * another driver: its history of deliveries keeps products, amounts and the zone, never the
 * person (least data; PLAN §11 2026-11-22).
 */
export function readsContact(
  order: Pick<Order, 'customerUid' | 'driverUid' | 'status'>,
  viewer: OrderActor,
): boolean {
  switch (viewer.role) {
    case 'customer':
      return order.customerUid !== null && order.customerUid === viewer.uid;
    case 'owner':
    case 'dispatcher':
      return true;
    case 'driver':
      return order.driverUid === viewer.uid && isWithDriver(order.status);
  }
}
