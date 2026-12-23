// What the order flows of the customer need around the app (PLAN 4.2, 4.6): a saved address, an
// order written the way the repository leaves it, and the map services answered locally.
import type { Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, type SeedUser } from '../../seed/data';
import { deleteDocument, writeDocument } from './emulator-admin';
import type { OwnDistributor } from './own-distributor';

export const NORTE = SEED_DISTRIBUTORS.a;
export const NORTE_PATH = `/d/${NORTE.slug}`;
/** The plant of Norte is at (-12.04, -77.04) and it reaches 5 km. */
export const INSIDE = { lat: -12.0464, lng: -77.0428 };
export const OUTSIDE = { lat: -12.3, lng: -76.8 };

const MINUTE_MS = 60_000;

/** Saves an address for the account, the way `/direcciones` leaves it. */
export async function saveAddress(
  account: SeedUser,
  place: { lat: number; lng: number } = INSIDE,
  label = 'Casa',
  slot = 'a0',
): Promise<void> {
  const now = new Date();
  await writeDocument(`users/${account.uid}/addresses/${slot}`, {
    label,
    addressLine: `Calle ${label} 123`,
    reference: 'Portón verde',
    location: place,
    createdAt: now,
    updatedAt: now,
  });
}

const zoneOf = (point: { lat: number; lng: number }) => ({
  lat: (Math.floor(point.lat * 100) + 0.5) / 100,
  lng: (Math.floor(point.lng * 100) + 0.5) / 100,
});

interface FinishedOrder {
  id: string;
  status: 'delivered' | 'cancelled';
  lines: { productId: string; quantity: number; unitPriceCents: number; name: string }[];
  /** For a cancelled order. */
  reason?: string;
  note?: string;
}

/**
 * An order that is over, for a customer, as the seed writes one: lines, contact, a log entry per
 * change. No live order is left behind, so the customer may order again.
 *
 * Only for a shop of the test (`ownDistributor`), never seeded Norte: it is dated an hour ago,
 * which in the first hour of a day in Peru is "yesterday", inside the days whose figures the
 * report specs count (`report-range.ts`).
 */
export async function writeFinishedOrder(
  shop: OwnDistributor,
  account: SeedUser,
  order: FinishedOrder,
): Promise<void> {
  const base = `distributors/${shop.id}`;
  const point = { lat: shop.plant.latitude, lng: shop.plant.longitude };
  const createdAt = new Date(Date.now() - 60 * MINUTE_MS);
  const endedAt = new Date(createdAt.getTime() + 30 * MINUTE_MS);
  const lines = order.lines.map((line) => ({
    productId: line.productId,
    saleMode: 'refill',
    quantity: line.quantity,
    brand: 'Marca Uno',
    name: line.name,
    weightKg: 10,
    listPriceCents: line.unitPriceCents,
    unitPriceCents: line.unitPriceCents,
    discountCents: 0,
    promotionId: null,
    promotionTitle: null,
  }));
  const totalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
  const isDelivered = order.status === 'delivered';
  const lastEntryId = `${order.id.slice(0, 18)}E1`;
  await writeDocument(`${base}/orders/${order.id}`, {
    status: order.status,
    origin: 'app',
    customerUid: account.uid,
    zone: zoneOf(point),
    lines,
    currency: 'PEN',
    totalCents,
    outsideCoverage: false,
    promisedMinutes: 25,
    // A delivered order was delivered by someone: its rating names that driver (2026-12-13).
    driverUid: isDelivered ? 'driver-x' : null,
    shiftId: null,
    createdBy: account.uid,
    createdAt,
    updatedAt: endedAt,
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: isDelivered ? endedAt : null,
    cancelledAt: isDelivered ? null : endedAt,
    payment: isDelivered
      ? { method: 'cash', amountCents: totalCents, paidWithCents: totalCents, changeCents: 0 }
      : null,
    cancellation: isDelivered ? null : { reason: order.reason ?? 'outOfStock' },
    lastEntryId,
  });
  await writeDocument(`${base}/orderContacts/${order.id}`, {
    customerUid: account.uid,
    customerName: account.displayName,
    customerPhone: account.phone,
    address: { point, line: 'Calle Casa 123', reference: null },
    createdAt,
  });
  const entry = { previousDriverUid: null, driverUid: null };
  await writeDocument(`${base}/orders/${order.id}/history/${order.id.slice(0, 18)}E0`, {
    ...entry,
    from: null,
    to: 'pending',
    at: createdAt,
    byUid: account.uid,
    byRole: 'customer',
    reason: null,
    note: null,
  });
  await writeDocument(`${base}/orders/${order.id}/history/${lastEntryId}`, {
    ...entry,
    from: 'pending',
    to: order.status,
    at: endedAt,
    byUid: isDelivered ? 'driver-x' : 'office-x',
    byRole: isDelivered ? 'driver' : 'owner',
    reason: isDelivered ? null : (order.reason ?? 'outOfStock'),
    note: order.note ?? null,
  });
  await deleteDocument(`${base}/liveOrders/${account.uid}`);
}

const TILE = /^https:\/\/tile\.openstreetmap\.org\//;
const GEOCODER = /^https:\/\/nominatim\.openstreetmap\.org\/search/;
// A 1x1 beige PNG: the stand-in of every tile.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);
const PARK = { lat: '-12.0464', lon: '-77.0428', display_name: 'Parque Uno, Lima, Perú' };

/** The tiles and the geocoder are never the real ones: both are answered here. */
export async function stubMapServices(page: Page): Promise<void> {
  await page.route(TILE, (route) => route.fulfill({ contentType: 'image/png', body: TILE_PNG }));
  await page.route(GEOCODER, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([PARK]) }),
  );
}
