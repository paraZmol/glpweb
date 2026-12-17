// PLAN 8.1, §11 2026-12-16: the summaries of a closed day of the reports. dailyOps (the operation,
// without money) is read by the owner and the dispatcher; dailySales (the money) by the owner
// only (glp-domain §6.14). A summary is stored only for a day already over in Peru, while the
// distributor is writable, signed by whoever stores it; no driver, customer or other distributor
// reads or writes either, and nobody deletes them.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WAIT_BANDS } from '../../src/domain/reports/delivery-stats';
import { encodeDrivers, MAX_DRIVERS_TEXT_LENGTH } from '../../src/domain/reports/driver-codec';
import {
  DAY_SUMMARY_VERSION,
  MAX_REPORT_RANGE_DAYS,
  MAX_SUMMARY_DRIVERS,
  MAX_SUMMARY_PRODUCTS,
} from '../../src/domain/reports/constants';
import { summarizeOperation } from '../../src/domain/reports/operations';
import { addDays, dayEndOf, reportDayOf } from '../../src/domain/reports/report-day';
import { summarizeSales } from '../../src/domain/reports/sales';
import { delivered, order } from '../../src/domain/reports/test-fixtures';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  memberDoc,
  seedDoc,
  seededControlDoc,
  seedWorld,
  verified,
  without,
  WORLD,
} from './helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const EXPIRED = WORLD.expired.d;
const OWNER = 'owner-a';
const DISPATCHER = 'dispatcher-a';
const DRIVER = 'driver-a';
const CO_OWNER = 'owner-a2';
const DAY_MS = 24 * 60 * 60 * 1000;
const STATUSES = {
  pending: 0,
  assigned: 0,
  onTheWay: 0,
  arrived: 0,
  delivered: 2,
  cancelled: 1,
};
const REASONS = {
  customerRequest: 0,
  noEmptyCylinder: 0,
  customerUnreachable: 0,
  outOfStock: 0,
  outOfCoverage: 0,
  duplicate: 1,
  other: 0,
};

const TODAY = reportDayOf(new Date());
/** Days over, inside the window of 400 days and after the seeded founding (2026-02-01). */
const PAST_DAY = addDays(TODAY, -30);
const OTHER_PAST_DAY = addDays(TODAY, -31);
const YESTERDAY = addDays(TODAY, -1);
const TOMORROW = addDays(TODAY, 1);
const AT = Timestamp.fromDate(new Date('2026-03-11T12:00:00Z'));
const HOURS_AGO = (hours: number) => Timestamp.fromMillis(Date.now() - hours * 60 * 60 * 1000);
const RANGE_FROM = addDays(TODAY, -40);

const as = (uid: string) => verified(env, uid);
const opsPath = (d: string, day: string) => `distributors/${d}/dailyOps/${day}`;
const salesPath = (d: string, day: string) => `distributors/${d}/dailySales/${day}`;

const ORDERS = [
  delivered(20),
  delivered(40, 'driver-2'),
  order({ status: 'cancelled', cancellation: { reason: 'duplicate' } }),
];

/** The operation of a day as the repository stores it: its drivers as one text. */
function opsDoc(by: string, day = PAST_DAY, change: Record<string, unknown> = {}) {
  const operation = summarizeOperation(day, ORDERS);
  return {
    ...operation,
    drivers: encodeDrivers(operation.drivers),
    version: DAY_SUMMARY_VERSION,
    computedBy: by,
    computedAt: serverTimestamp(),
    ...change,
  };
}

/** The sales of a day as the repository stores them. */
function salesDoc(by: string, day = PAST_DAY, change: Record<string, unknown> = {}) {
  return {
    ...summarizeSales(day, 'PEN', ORDERS),
    version: DAY_SUMMARY_VERSION,
    computedBy: by,
    computedAt: serverTimestamp(),
    ...change,
  };
}

const storeOps = (db: Db, data: Record<string, unknown>, day = PAST_DAY, d = A) =>
  setDoc(doc(db, opsPath(d, day)), data);
const storeSales = (db: Db, data: Record<string, unknown>, day = PAST_DAY, d = A) =>
  setDoc(doc(db, salesPath(d, day)), data);

const seeded = (data: Record<string, unknown>, at = AT) => ({ ...data, computedAt: at });
const seedOps = (d = A, day = PAST_DAY, by = OWNER, at = AT) =>
  seedDoc(env, opsPath(d, day), seeded(opsDoc(by, day), at));
const seedSales = (d = A, day = PAST_DAY, by = OWNER, at = AT) =>
  seedDoc(env, salesPath(d, day), seeded(salesDoc(by, day), at));

const listDays = (db: Db, collectionId: string, cap = MAX_REPORT_RANGE_DAYS, d = A) =>
  getDocs(
    query(
      collection(db, `distributors/${d}/${collectionId}`),
      where('day', '>=', RANGE_FROM),
      where('day', '<=', TODAY),
      orderBy('day'),
      limit(cap),
    ),
  );

/** Moves the founding of A (its control's createdAt). */
const foundedAt = (createdAt: Timestamp) =>
  seedDoc(
    env,
    `distributors/${A}/private/control`,
    seededControlDoc(OWNER, { slug: WORLD.a.slug, createdAt }),
  );

/** One driver of the text of the operation, under `uid`. */
const driverEntry = (uid: string) =>
  `${uid}:1,1,1,20,${Array.from({ length: WAIT_BANDS }, (_, band) => (band === 4 ? 1 : 0)).join(',')};`;

/** A map with `count` keys. */
const keys = (count: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${index}`, {}]));

beforeAll(async () => {
  env = await createEnv('day-summaries');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
});

describe('storing the operation of a day', () => {
  it.each([OWNER, DISPATCHER])('lets %s store a day already over', async (uid) => {
    await assertSucceeds(storeOps(as(uid), opsDoc(uid)));
  });

  it('lets the owner store yesterday, over at midnight in Peru', async () => {
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, YESTERDAY), YESTERDAY));
  });

  it.each([
    ['today', TODAY],
    ['tomorrow', TOMORROW],
  ])('refuses %s, not over yet', async (_label, day) => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day), day));
  });

  it.each([DRIVER, CUSTOMER_UID, 'owner-b', 'dispatcher-b'])('refuses %s', async (uid) => {
    await assertFails(storeOps(as(uid), opsDoc(uid)));
  });

  it('refuses a visitor', async () => {
    await assertFails(storeOps(anonymous(env), opsDoc(OWNER)));
  });

  it.each([
    ['suspended', SUSPENDED, 'owner-suspended'],
    ['with its trial over', EXPIRED, 'owner-expired'],
  ])('refuses a distributor %s (read-only)', async (_label, d, uid) => {
    await assertFails(storeOps(as(uid), opsDoc(uid), PAST_DAY, d));
  });

  it('refuses a day that started 400 days ago or more, and takes one a little younger', async () => {
    await foundedAt(Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')));
    const old = addDays(TODAY, -401);
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, old), old));
    const recent = addDays(TODAY, -390);
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, recent), recent));
  });

  it('refuses a day over before the distributor was founded', async () => {
    await foundedAt(Timestamp.fromMillis(Date.now() - 10 * DAY_MS));
    const before = addDays(TODAY, -20);
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, before), before));
    const after = addDays(TODAY, -5);
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, after), after));
  });

  it.each(['2026-3-10', '2026-03-10x', '10-03-2026', 'hoy', '2026-13-01', '2026-02-30'])(
    'refuses the id %s',
    async (day) => {
      await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day), day));
    },
  );

  it('refuses a summary that names another day', async () => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, OTHER_PAST_DAY)));
  });

  it.each([
    ['signed by another account', { computedBy: DISPATCHER }],
    ['dated by the client', { computedAt: AT }],
    ['of another version', { version: 1 }],
    ['with a negative count', { orders: -1 }],
    ['with a fractional count', { fullUnits: 1.5 }],
    ['with an unknown status', { byStatus: { ...STATUSES, lost: 1 } }],
    ['without a status', { byStatus: without(STATUSES, 'arrived') }],
    ['with a negative status count', { byStatus: { ...STATUSES, delivered: -1 } }],
    ['with a status count as text', { byStatus: { ...STATUSES, cancelled: '1' } }],
    ['with a huge status count', { byStatus: { ...STATUSES, pending: 100000000 } }],
    ['with an unknown origin', { byOrigin: { app: 0, phone: 0, web: 1 } }],
    ['with a negative origin count', { byOrigin: { app: -1, phone: 0 } }],
    ['with a fractional origin count', { byOrigin: { app: 0, phone: 0.5 } }],
    ['with an unknown reason', { cancelled: { ...REASONS, whim: 1 } }],
    ['without a reason', { cancelled: without(REASONS, 'other') }],
    ['with a negative reason count', { cancelled: { ...REASONS, duplicate: -2 } }],
    ['with a reason count as a map', { cancelled: { ...REASONS, outOfStock: { n: 1 } } }],
    ['with drivers as a map', { drivers: { 'driver-1': {} } }],
    ['with drivers as a list', { drivers: [] }],
    ['with a driver uid of other characters', { drivers: driverEntry('driver/1') }],
    ['with a driver missing a band', { drivers: driverEntry('driver-1').replace(',0;', ';') }],
    [
      'with a negative wait',
      { drivers: driverEntry('driver-1').replace(':1,1,1,20', ':1,1,1,-20') },
    ],
    ['with a formula in the drivers', { drivers: `=1+1;${driverEntry('driver-1')}` }],
    ['with money in it', { totalCents: 100 }],
  ])('refuses a summary %s', async (_label, change) => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, change)));
  });

  it('refuses a summary without a field', async () => {
    await assertFails(storeOps(as(OWNER), without(opsDoc(OWNER), 'refillUnits')));
  });

  it('takes the largest drivers text and refuses one over the length cap', async () => {
    const entry = (i: number) =>
      `${String(i).padStart(128, 'u')}:${Array.from({ length: WAIT_BANDS + 4 }, () => '9'.repeat(9)).join(',')};`;
    const largest = Array.from({ length: MAX_SUMMARY_DRIVERS }, (_, i) => entry(i)).join('');
    const tooLong = Array.from({ length: 108 }, (_, i) => entry(i)).join('');
    expect(largest.length).toBeLessThanOrEqual(MAX_DRIVERS_TEXT_LENGTH);
    expect(tooLong.length).toBeGreaterThan(MAX_DRIVERS_TEXT_LENGTH);
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, { drivers: largest })));
    await assertFails(
      storeOps(as(OWNER), opsDoc(OWNER, OTHER_PAST_DAY, { drivers: tooLong }), OTHER_PAST_DAY),
    );
  });

  it('lets the owner store again a day it stored more than an hour ago', async () => {
    await seedOps(A, PAST_DAY, OWNER, HOURS_AGO(2));
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER)));
  });

  it('refuses the owner storing again within the hour what it stored itself', async () => {
    await seedOps(A, PAST_DAY, OWNER, HOURS_AGO(0.5));
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER)));
  });

  // Security review 2026-12-16: the owner replaces at once an operation another account stored.
  it('lets the owner replace at once an operation the dispatcher stored', async () => {
    await seedOps(A, PAST_DAY, DISPATCHER, HOURS_AGO(0));
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER)));
  });

  it.each([
    ['the owner', OWNER],
    ['another dispatcher', DISPATCHER],
  ])('does not let the dispatcher rewrite a day stored by %s', async (_label, by) => {
    await seedOps(A, PAST_DAY, by, HOURS_AGO(2));
    await assertFails(storeOps(as(DISPATCHER), opsDoc(DISPATCHER)));
  });

  it('lets nobody delete one', async () => {
    await seedOps();
    await assertFails(deleteDoc(doc(as(OWNER), opsPath(A, PAST_DAY))));
  });
});

describe('reading the operation', () => {
  beforeEach(async () => {
    await seedOps();
    await seedOps(B);
  });

  it.each([OWNER, DISPATCHER])('lets %s read a day and list a range', async (uid) => {
    await assertSucceeds(getDoc(doc(as(uid), opsPath(A, PAST_DAY))));
    await assertSucceeds(listDays(as(uid), 'dailyOps'));
  });

  it('lets a read-only distributor read its own', async () => {
    await seedOps(SUSPENDED);
    await assertSucceeds(getDoc(doc(as('owner-suspended'), opsPath(SUSPENDED, PAST_DAY))));
  });

  it.each([DRIVER, CUSTOMER_UID, 'owner-b', 'dispatcher-b'])('refuses %s', async (uid) => {
    await assertFails(getDoc(doc(as(uid), opsPath(A, PAST_DAY))));
    await assertFails(listDays(as(uid), 'dailyOps'));
  });

  it('refuses a range longer than the cap', async () => {
    await assertFails(listDays(as(OWNER), 'dailyOps', MAX_REPORT_RANGE_DAYS + 1));
  });
});

describe('storing the sales of a day', () => {
  it('lets the owner store a day already over', async () => {
    await assertSucceeds(storeSales(as(OWNER), salesDoc(OWNER)));
  });

  it.each([DISPATCHER, DRIVER, CUSTOMER_UID, 'owner-b'])('refuses %s', async (uid) => {
    await assertFails(storeSales(as(uid), salesDoc(uid)));
  });

  it('refuses today', async () => {
    await assertFails(storeSales(as(OWNER), salesDoc(OWNER, TODAY), TODAY));
  });

  it('refuses a read-only distributor', async () => {
    await assertFails(
      storeSales(as('owner-suspended'), salesDoc('owner-suspended'), PAST_DAY, SUSPENDED),
    );
  });

  it.each([
    ['signed by another account', { computedBy: 'owner-b' }],
    ['dated by the client', { computedAt: AT }],
    ['with negative money', { totalCents: -1 }],
    ['with fractional money', { discountCents: 0.5 }],
    ['with a lowercase currency', { currency: 'pen' }],
    ['with an unknown method', { byMethod: { card: { count: 1, cents: 100 } } }],
    ['with products as a list', { products: [] }],
    ['with an extra field', { note: 'x' }],
  ])('refuses sales %s', async (_label, change) => {
    await assertFails(storeSales(as(OWNER), salesDoc(OWNER, PAST_DAY, change)));
  });

  it('refuses sales without a field', async () => {
    await assertFails(storeSales(as(OWNER), without(salesDoc(OWNER), 'discountCents')));
  });

  it('takes up to the cap of product lines and refuses one more', async () => {
    await assertSucceeds(
      storeSales(as(OWNER), salesDoc(OWNER, PAST_DAY, { products: keys(MAX_SUMMARY_PRODUCTS) })),
    );
    await assertFails(
      storeSales(
        as(OWNER),
        salesDoc(OWNER, OTHER_PAST_DAY, { products: keys(MAX_SUMMARY_PRODUCTS + 1) }),
        OTHER_PAST_DAY,
      ),
    );
  });

  it('takes up to the cap of drivers and refuses one more', async () => {
    await assertSucceeds(
      storeSales(as(OWNER), salesDoc(OWNER, PAST_DAY, { drivers: keys(MAX_SUMMARY_DRIVERS) })),
    );
    await assertFails(
      storeSales(
        as(OWNER),
        salesDoc(OWNER, OTHER_PAST_DAY, { drivers: keys(MAX_SUMMARY_DRIVERS + 1) }),
        OTHER_PAST_DAY,
      ),
    );
  });

  it('refuses a day older than the window', async () => {
    const old = addDays(TODAY, -401);
    await assertFails(storeSales(as(OWNER), salesDoc(OWNER, old), old));
  });

  it('does not let the dispatcher rewrite the sales the owner stored', async () => {
    await seedSales(A, PAST_DAY, OWNER, HOURS_AGO(2));
    await assertFails(storeSales(as(DISPATCHER), salesDoc(DISPATCHER)));
  });

  it('lets the owner store sales again after an hour, not before, and nobody delete them', async () => {
    await seedSales(A, PAST_DAY, OWNER, HOURS_AGO(0.5));
    await assertFails(storeSales(as(OWNER), salesDoc(OWNER)));
    await seedSales(A, PAST_DAY, OWNER, HOURS_AGO(2));
    await assertSucceeds(storeSales(as(OWNER), salesDoc(OWNER)));
    await assertFails(deleteDoc(doc(as(OWNER), salesPath(A, PAST_DAY))));
  });

  // A co-owner may replace the sales another owner stored (PLAN §11, like risk (b) of phase 5).
  it('lets a co-owner replace at once the sales another owner stored', async () => {
    await seedDoc(env, `distributors/${A}/members/${CO_OWNER}`, memberDoc(A, CO_OWNER, 'owner'));
    await seedSales(A, PAST_DAY, OWNER, HOURS_AGO(0));
    await assertSucceeds(storeSales(as(CO_OWNER), salesDoc(CO_OWNER)));
  });
});

// glp-domain §6.14: a role other than the owner reads no sales totals.
describe('invariant 14: only the owner reads the money of a day', () => {
  beforeEach(async () => {
    await seedSales();
    await seedSales(B);
  });

  it('lets the owner read a day and list a range', async () => {
    await assertSucceeds(getDoc(doc(as(OWNER), salesPath(A, PAST_DAY))));
    await assertSucceeds(listDays(as(OWNER), 'dailySales'));
  });

  it.each([DISPATCHER, DRIVER, CUSTOMER_UID, 'owner-b', 'dispatcher-b'])(
    'refuses %s',
    async (uid) => {
      await assertFails(getDoc(doc(as(uid), salesPath(A, PAST_DAY))));
      await assertFails(listDays(as(uid), 'dailySales'));
    },
  );

  it('refuses a visitor', async () => {
    await assertFails(getDoc(doc(anonymous(env), salesPath(A, PAST_DAY))));
  });

  it('refuses a range longer than the cap', async () => {
    await assertFails(listDays(as(OWNER), 'dailySales', MAX_REPORT_RANGE_DAYS + 1));
  });
});

describe('the end of the day in the rules matches the domain', () => {
  it('is 05:00 UTC of the next day', () => {
    // The rule starts the day 5 hours after its UTC midnight (Peru is UTC−5) and ends it 24 later.
    expect(dayEndOf('2026-03-10').getTime()).toBe(Date.UTC(2026, 2, 10) + 29 * 60 * 60 * 1000);
  });
});
