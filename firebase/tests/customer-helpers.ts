// Shared data of the tests of the book of customers (PLAN 4.9): cards as the repository writes
// them, and a driver carrying an order to the phone of a card. Invented names and numbers.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { serverTimestamp, Timestamp } from 'firebase/firestore';
import type { OrderStatus } from '../../src/domain/orders/status';
import { seedDoc, WORLD } from './helpers';
import { INSIDE, seedOrder, seedShiftOf, storedOrder } from './order-helpers';

/** The phone of `newContact`/`storedContact`: every seeded order is for this card. */
export const CARD_PHONE = '900000002';
export const OTHER_PHONE = '900000072';
export const DOOR = { lat: -12.0561, lng: -77.0433 };
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));

export const customerPath = (d: string, phone: string = CARD_PHONE) =>
  `distributors/${d}/customers/${phone}`;

/** A whole card as the office saves it, signed now, with the point it put. */
export function officeCard(by: string, change: Record<string, unknown> = {}) {
  return {
    phone: CARD_PHONE,
    name: 'C. Persona',
    addressLine: 'Calle Uno 123',
    reference: 'Portón azul',
    point: INSIDE,
    pointBy: by,
    pointAt: serverTimestamp(),
    updatedBy: by,
    updatedAt: serverTimestamp(),
    consentBy: by,
    consentAt: serverTimestamp(),
    lastOrderAt: serverTimestamp(),
    ...change,
  };
}

/** What a driver would create at a door with no card (it may not: legal-compliance 2026-12-21). */
export function doorCard(by: string, change: Record<string, unknown> = {}) {
  return {
    phone: CARD_PHONE,
    name: null,
    addressLine: null,
    reference: null,
    point: DOOR,
    pointBy: by,
    pointAt: serverTimestamp(),
    updatedBy: null,
    updatedAt: null,
    ...change,
  };
}

/** A card saved long ago by the dispatcher, the point put by the office then. */
export function storedCard(change: Record<string, unknown> = {}) {
  return officeCard('dispatcher-a', {
    pointAt: PAST,
    updatedAt: PAST,
    consentAt: PAST,
    lastOrderAt: PAST,
    ...change,
  });
}

export const seedCard = (
  env: RulesTestEnvironment,
  d: string = WORLD.a.d,
  change: Record<string, unknown> = {},
  phone: string = CARD_PHONE,
) => seedDoc(env, customerPath(d, phone), storedCard({ phone, ...change }));

/**
 * `driver` carries order `id` (for CARD_PHONE) in `status`, named by its approved shift as its
 * current order: a phone order unless `origin` says 'app' (whose customer typed the phone).
 * `orderOf` gives the order to another driver while the shift still names it.
 */
export async function seedCarried(
  env: RulesTestEnvironment,
  options: {
    id: string;
    status: OrderStatus;
    driver?: string;
    orderOf?: string;
    d?: string;
    origin?: 'phone' | 'app';
  },
): Promise<void> {
  const driver = options.driver ?? 'driver-a';
  const d = options.d ?? WORLD.a.d;
  const orderOf = options.orderOf ?? driver;
  const fromApp = options.origin === 'app';
  const origin = fromApp ? {} : { origin: 'phone', customerUid: null, createdBy: 'dispatcher-a' };
  await seedOrder(
    env,
    options.id,
    storedOrder(options.status, { driverUid: orderOf, ...origin }),
    d,
  );
  await seedShiftOf(env, driver, { currentOrderId: options.id }, d);
}
