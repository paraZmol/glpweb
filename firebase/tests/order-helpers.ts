// Shared data of the order rules tests (PLAN 4.3): orders, their log entries and the documents
// that go with them, as the repository writes them. Invented names and numbers: the repo is public.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import type { GeoPoint } from '../../src/domain/geo/distance';
import { zoneOf } from '../../src/domain/orders/contact';
import { promisedMinutesFor } from '../../src/domain/orders/creation';
import type { OrderStatus } from '../../src/domain/orders/status';
import { STATUS_TIMESTAMP } from '../../src/domain/orders/status';
import { type Db, memberDoc, productDoc, productPath, seedDoc, WORLD } from './helpers';
import { seedShift, shiftId, shiftPath, storedShift } from './shift-helpers';

export const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));

/** The plant of every seeded distributor (`distributorDoc`), with its 5 km circle. */
export const PLANT: GeoPoint = { lat: -12.0464, lng: -77.0428 };
/** About 1 km from the plant. */
export const INSIDE: GeoPoint = { lat: -12.055, lng: -77.0428 };
/** About 17 km from the plant. */
export const OUTSIDE: GeoPoint = { lat: -12.2, lng: -77.0428 };

/** A second driver of A, to reassign to. */
export const OTHER_DRIVER = 'driver-a2';
export const INACTIVE_DRIVER = 'driver-a-off';

/**
 * The approved shift of each driver of the tests (PLAN 4.5), seeded by `seedDrivers` (A) and
 * `seedShiftOf` (anywhere); a dispatcher carries one too, so a test can prove the member check
 * apart from the shift check.
 */
const SHIFT_OF: Record<string, string> = {
  'driver-a': shiftId('DrvA'),
  'driver-a2': shiftId('DrvA2'),
  'driver-a-off': shiftId('DrvAoff'),
  'dispatcher-a': shiftId('DispA'),
  'driver-b': shiftId('DrvB'),
  'driver-suspended': shiftId('DrvSusp'),
};

export const shiftOf = (uid: string): string => SHIFT_OF[uid] ?? shiftId(uid);

/** Seeds the approved shift of `uid` in `d`, free (no current order) unless `change` says. */
export function seedShiftOf(
  env: RulesTestEnvironment,
  uid: string,
  change: Record<string, unknown> = {},
  d: string = WORLD.a.d,
): Promise<void> {
  return seedShift(env, shiftOf(uid), storedShift(uid, change), d);
}

/** An id with the shape of an automatic one, readable in a failure: `orderId('x1')`. */
export const autoId = (label: string) => label.padEnd(20, '0').slice(0, 20);
export const orderId = (label: string) => autoId(`Ord${label}`);
export const entryId = (label: string) => autoId(`Ent${label}`);

export const orderPath = (d: string, id: string) => `distributors/${d}/orders/${id}`;
export const entryPath = (d: string, id: string, entry: string) =>
  `distributors/${d}/orders/${id}/history/${entry}`;
export const livePath = (d: string, uid: string) => `distributors/${d}/liveOrders/${uid}`;
export const contactPath = (d: string, id: string) => `distributors/${d}/orderContacts/${id}`;
/** The key of an order's tracking (PLAN 6.1, §11 2026-12-16). */
export const orderTrackingPath = (d: string, id: string) => `distributors/${d}/orderTracking/${id}`;

/** The tracking key the driver writes when it sets out, stamped now. */
export function newOrderTracking(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key: 'Track000000000000001',
    driverUid: 'driver-a',
    customerUid: 'customer',
    startedAt: serverTimestamp(),
    ...change,
  };
}
/** The rating of the delivery of an order (user 2026-12-13): apart from it, same id. */
export const ratingPath = (d: string, id: string) => `distributors/${d}/ratings/${id}`;

/** A rating as the repository writes it: the order's customer and driver, stamped now. */
export function newRating(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    customerUid: 'customer',
    driverUid: 'driver-a',
    score: 4,
    createdAt: serverTimestamp(),
    ...change,
  };
}

/** p00: 10 kg, refill S/ 52.00 and full S/ 185.00 (`productDoc`). */
export const REFILL_LINE = {
  productId: 'p00',
  saleMode: 'refill',
  quantity: 2,
  brand: 'Marca Uno',
  name: 'Balón 10 kg',
  weightKg: 10,
  listPriceCents: 5200,
  unitPriceCents: 5200,
  discountCents: 0,
  promotionId: null,
  promotionTitle: null,
};

export function line(change: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...REFILL_LINE, ...change };
}

/** p01: 45 kg, refill only. p02: off sale. p03 … p08: 10 kg products for the read cap. */
export async function seedCatalog(env: RulesTestEnvironment, d: string): Promise<void> {
  const stamps = { createdAt: PAST, updatedAt: PAST };
  await seedDoc(env, productPath(d, 'p00'), productDoc(stamps));
  await seedDoc(
    env,
    productPath(d, 'p01'),
    productDoc({
      ...stamps,
      weightKg: 45,
      name: 'Balón 45 kg',
      refillPriceCents: 21000,
      fullPriceCents: null,
    }),
  );
  await seedDoc(env, productPath(d, 'p02'), productDoc({ ...stamps, active: false }));
  for (const slot of ['p03', 'p04', 'p05', 'p06', 'p07', 'p08']) {
    await seedDoc(env, productPath(d, slot), productDoc(stamps));
  }
}

/** Drivers of A besides `driver-a`: one more, and one switched off. */
export async function seedDrivers(env: RulesTestEnvironment): Promise<void> {
  const stamps = { createdAt: PAST, updatedAt: PAST };
  const a = WORLD.a.d;
  await seedDoc(
    env,
    `distributors/${a}/members/${OTHER_DRIVER}`,
    memberDoc(a, OTHER_DRIVER, 'driver', stamps),
  );
  await seedDoc(
    env,
    `distributors/${a}/members/${INACTIVE_DRIVER}`,
    memberDoc(a, INACTIVE_DRIVER, 'driver', { ...stamps, active: false }),
  );
  for (const uid of ['driver-a', OTHER_DRIVER, INACTIVE_DRIVER, 'dispatcher-a']) {
    await seedShiftOf(env, uid);
  }
}

const totalOf = (lines: Record<string, unknown>[]) =>
  lines.reduce((sum, l) => sum + Number(l.unitPriceCents) * Number(l.quantity), 0);

/**
 * A new order as the repository writes it; `point` sets the zone and the promised time (pass the
 * same point to `placeOrder`, which writes it in the contact).
 */
export function newOrder(
  createdBy: string,
  change: Record<string, unknown> = {},
  point: GeoPoint = INSIDE,
): Record<string, unknown> {
  const lines = (change.lines as Record<string, unknown>[] | undefined) ?? [line()];
  return {
    status: 'pending',
    origin: 'app',
    customerUid: createdBy,
    zone: zoneOf(point),
    lines,
    currency: 'PEN',
    totalCents: totalOf(lines),
    outsideCoverage: false,
    promisedMinutes: promisedMinutesFor(PLANT, point),
    driverUid: null,
    shiftId: null,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    ...change,
  };
}

/** A phone order taken by `uid` of the office. */
export function phoneOrder(
  uid: string,
  change: Record<string, unknown> = {},
  point: GeoPoint = INSIDE,
): Record<string, unknown> {
  return newOrder(uid, { origin: 'phone', customerUid: null, ...change }, point);
}

/**
 * The contact of a new order as the repository writes it (user 2026-11-22: apart from the
 * order), stamped now; `customerUid` must be the order's.
 */
export function newContact(
  customerUid: unknown,
  change: Record<string, unknown> = {},
  point: GeoPoint = INSIDE,
): Record<string, unknown> {
  return {
    customerUid,
    customerName: 'C. Persona',
    customerPhone: '900000002',
    address: { point, line: 'Calle Uno 123', reference: null },
    createdAt: serverTimestamp(),
    ...change,
  };
}

/** The contact of an order written long ago with the rules off. */
export function storedContact(
  customerUid: unknown,
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  return newContact(customerUid, { createdAt: PAST, ...change });
}

/** A log entry as the repository writes it, stamped now. */
export function logEntry(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    from: null,
    to: 'pending',
    at: serverTimestamp(),
    byUid: 'customer',
    byRole: 'customer',
    driverUid: null,
    previousDriverUid: null,
    reason: null,
    note: null,
    ...change,
  };
}

export interface Placing {
  d?: string;
  id?: string;
  order: Record<string, unknown>;
  /** The creation entry; `null` leaves it out. Defaults to the one of `order`. */
  entry?: Record<string, unknown> | null;
  /** `liveOrders` of the customer; `null` leaves it out. Defaults to naming the order. */
  live?: Record<string, unknown> | null;
  byRole?: string;
  /** The contact; `null` leaves it out. Defaults to `newContact` at `point`. */
  contact?: Record<string, unknown> | null;
  /** The exact point of the contact by default: the one `newOrder` got. */
  point?: GeoPoint;
  /**
   * Promotions the order takes (PLAN 4.2): slot → the fields its update writes; `lastOrderId`
   * defaults to this order.
   */
  promotions?: Record<string, Record<string, unknown>>;
  /** The distributor whose promotions the batch writes; the order's by default. */
  promotionsIn?: string;
  /**
   * The count of a delivery in its shift (PLAN 5.4): when the patch delivers, the shift's
   * soldLoad and lastDeliveredOrderId are written in the same batch. Defaults to `driver-a`'s
   * shift going from nothing sold to the 2 units of p00 of `REFILL_LINE`; `null` writes none.
   */
  count?: Count | null;
  /** The key of the order's tracking written in the same batch (setting it out, PLAN 6.1). */
  tracking?: Record<string, unknown>;
}

export interface Count {
  shiftId?: string;
  soldLoad?: Record<string, number>;
  /** Fields of the shift's update to change or add. */
  patch?: Record<string, unknown>;
}

/**
 * Creates an order with its contact, its first log entry and, for an app order, its
 * `liveOrders`, in one batch.
 */
export function placeOrder(db: Db, placing: Placing): Promise<void> {
  const d = placing.d ?? WORLD.a.d;
  const id = placing.id ?? orderId('new');
  const entry = entryId(`${id.slice(3, 10)}c`);
  const createdBy = String(placing.order.createdBy);
  const batch = writeBatch(db);
  batch.set(doc(db, orderPath(d, id)), { lastEntryId: entry, ...placing.order });
  if (placing.contact !== null) {
    batch.set(
      doc(db, contactPath(d, id)),
      placing.contact ?? newContact(placing.order.customerUid, {}, placing.point ?? INSIDE),
    );
  }
  if (placing.entry !== null) {
    const byRole = placing.byRole ?? (placing.order.origin === 'phone' ? 'owner' : 'customer');
    batch.set(
      doc(db, entryPath(d, id, entry)),
      placing.entry ?? logEntry({ byUid: createdBy, byRole }),
    );
  }
  for (const [slot, patch] of Object.entries(placing.promotions ?? {})) {
    const owner = placing.promotionsIn ?? d;
    batch.update(doc(db, `distributors/${owner}/promotions/${slot}`), {
      lastOrderId: id,
      ...patch,
    });
  }
  const isApp = placing.order.origin === 'app';
  if (placing.live !== null && (isApp || placing.live)) {
    batch.set(
      doc(db, livePath(d, String(placing.order.customerUid ?? createdBy))),
      placing.live ?? { orderId: id, updatedAt: serverTimestamp() },
    );
  }
  return batch.commit();
}

/** An order already in `status`, written long ago with the rules off. */
export function storedOrder(
  status: OrderStatus,
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  const stamps: Record<string, unknown> = {};
  const reached = ['assigned', 'onTheWay', 'arrived', 'delivered'];
  const path = status === 'cancelled' ? [] : reached.slice(0, reached.indexOf(status) + 1);
  for (const step of path) stamps[STATUS_TIMESTAMP[step as 'assigned']] = PAST;
  const carried = status !== 'pending' && status !== 'cancelled';
  return {
    ...newOrder('customer'),
    status,
    driverUid: carried ? 'driver-a' : null,
    shiftId: carried ? shiftOf('driver-a') : null,
    createdAt: PAST,
    updatedAt: PAST,
    lastEntryId: entryId('seeded'),
    ...stamps,
    ...(status === 'delivered' ? { payment: { method: 'yape', amountCents: 10400 } } : {}),
    ...(status === 'cancelled'
      ? { cancelledAt: PAST, cancellation: { reason: 'customerRequest' } }
      : {}),
    ...change,
  };
}

/** Seeds an order with its contact and a first log entry, the rules off. */
export async function seedOrder(
  env: RulesTestEnvironment,
  id: string,
  data: Record<string, unknown>,
  d: string = WORLD.a.d,
): Promise<void> {
  await seedDoc(env, orderPath(d, id), data);
  await seedDoc(env, contactPath(d, id), storedContact(data.customerUid ?? null));
  await seedDoc(env, entryPath(d, id, entryId('seeded')), logEntry({ at: PAST, to: data.status }));
}

export interface Move {
  d?: string;
  id: string;
  /** The fields of the order that change; `updatedAt` and `lastEntryId` are added unless it names them. */
  patch: Record<string, unknown>;
  /** The entry; `null` writes none (the order still names a new one). */
  entry: Record<string, unknown> | null;
  entryLabel?: string;
  /** Leaves `lastEntryId` as it was. */
  keepEntryId?: boolean;
  /**
   * The shift the order is given to (PLAN 4.5): it names the order in the same batch. Fields of
   * `shiftPatch` change or add to that write.
   */
  shift?: string;
  shiftPatch?: Record<string, unknown>;
  /**
   * Promotions a cancellation gives units back to (user 2026-12-13): slot → the fields its update
   * writes; `lastCancelledOrderId` defaults to this order.
   */
  promotions?: Record<string, Record<string, unknown>>;
  /** The distributor whose promotions the batch writes; the order's by default. */
  promotionsIn?: string;
  /**
   * The count of a delivery in its shift (PLAN 5.4): when the patch delivers, the shift's
   * soldLoad and lastDeliveredOrderId are written in the same batch. Defaults to `driver-a`'s
   * shift going from nothing sold to the 2 units of p00 of `REFILL_LINE`; `null` writes none.
   */
  count?: Count | null;
  /** The key of the order's tracking written in the same batch (setting it out, PLAN 6.1). */
  tracking?: Record<string, unknown>;
}

export interface Count {
  shiftId?: string;
  soldLoad?: Record<string, number>;
  /** Fields of the shift's update to change or add. */
  patch?: Record<string, unknown>;
}

/** One change of status: the order's patch and its log entry, in one batch. */
export function moveOrder(db: Db, move: Move): Promise<void> {
  const d = move.d ?? WORLD.a.d;
  const entry = entryId(move.entryLabel ?? `${move.id.slice(3, 9)}m`);
  const batch = writeBatch(db);
  batch.update(doc(db, orderPath(d, move.id)), {
    updatedAt: serverTimestamp(),
    ...(move.keepEntryId ? {} : { lastEntryId: entry }),
    ...move.patch,
  });
  if (move.entry) batch.set(doc(db, entryPath(d, move.id, entry)), move.entry);
  if (move.patch.status === 'delivered' && move.count !== null) {
    const count = move.count ?? {};
    batch.update(doc(db, shiftPath(d, count.shiftId ?? shiftOf('driver-a'))), {
      soldLoad: count.soldLoad ?? { p00: 2 },
      lastDeliveredOrderId: move.id,
      updatedAt: serverTimestamp(),
      ...count.patch,
    });
  }
  if (move.shift) {
    batch.update(doc(db, shiftPath(d, move.shift)), {
      currentOrderId: move.id,
      updatedAt: serverTimestamp(),
      ...move.shiftPatch,
    });
  }
  if (move.tracking) batch.set(doc(db, orderTrackingPath(d, move.id)), move.tracking);
  for (const [slot, patch] of Object.entries(move.promotions ?? {})) {
    batch.update(doc(db, `distributors/${move.promotionsIn ?? d}/promotions/${slot}`), {
      lastCancelledOrderId: move.id,
      ...patch,
    });
  }
  return batch.commit();
}
