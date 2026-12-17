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
  seedDoc,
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

const PAST_DAY = '2026-03-10';
const TODAY = reportDayOf(new Date());
const YESTERDAY = addDays(TODAY, -1);
const TOMORROW = addDays(TODAY, 1);
const AT = Timestamp.fromDate(new Date('2026-03-11T12:00:00Z'));

const as = (uid: string) => verified(env, uid);
const opsPath = (d: string, day: string) => `distributors/${d}/dailyOps/${day}`;
const salesPath = (d: string, day: string) => `distributors/${d}/dailySales/${day}`;

const ORDERS = [
  delivered(20),
  delivered(40, 'driver-2'),
  order({ status: 'cancelled', cancellation: { reason: 'duplicate' } }),
];

/** The operation of a day as the repository stores it. */
function opsDoc(by: string, day = PAST_DAY, change: Record<string, unknown> = {}) {
  return {
    ...summarizeOperation(day, ORDERS),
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

const seeded = (data: Record<string, unknown>) => ({ ...data, computedAt: AT });
const seedOps = (d = A, day = PAST_DAY) =>
  seedDoc(env, opsPath(d, day), seeded(opsDoc(OWNER, day)));
const seedSales = (d = A, day = PAST_DAY) =>
  seedDoc(env, salesPath(d, day), seeded(salesDoc(OWNER, day)));

const listDays = (db: Db, collectionId: string, cap = MAX_REPORT_RANGE_DAYS, d = A) =>
  getDocs(
    query(
      collection(db, `distributors/${d}/${collectionId}`),
      where('day', '>=', '2026-03-01'),
      where('day', '<=', '2026-03-31'),
      orderBy('day'),
      limit(cap),
    ),
  );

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

  it.each(['2026-3-10', '2026-03-10x', '10-03-2026', 'hoy', '2026-13-01', '2026-02-30'])(
    'refuses the id %s',
    async (day) => {
      await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day), day));
    },
  );

  it('refuses a summary that names another day', async () => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, '2026-03-09')));
  });

  it.each([
    ['signed by another account', { computedBy: DISPATCHER }],
    ['dated by the client', { computedAt: AT }],
    ['of another version', { version: 2 }],
    ['with a negative count', { orders: -1 }],
    ['with a fractional count', { fullUnits: 1.5 }],
    ['with an unknown status', { byStatus: { lost: 1 } }],
    ['with an unknown origin', { byOrigin: { web: 1 } }],
    ['with an unknown reason', { cancelled: { whim: 1 } }],
    ['with drivers as a list', { drivers: [] }],
    ['with money in it', { totalCents: 100 }],
  ])('refuses a summary %s', async (_label, change) => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, change)));
  });

  it('refuses a summary without a field', async () => {
    await assertFails(storeOps(as(OWNER), without(opsDoc(OWNER), 'refillUnits')));
  });

  it('takes up to the cap of drivers and refuses one more', async () => {
    await assertSucceeds(
      storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, { drivers: keys(MAX_SUMMARY_DRIVERS) })),
    );
    await assertFails(
      storeOps(
        as(OWNER),
        opsDoc(OWNER, '2026-03-11', { drivers: keys(MAX_SUMMARY_DRIVERS + 1) }),
        '2026-03-11',
      ),
    );
  });

  it('lets the owner compute a stored day again', async () => {
    await seedOps();
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER)));
  });

  it('does not let the dispatcher rewrite a stored day', async () => {
    await seedOps();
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
        salesDoc(OWNER, '2026-03-11', { products: keys(MAX_SUMMARY_PRODUCTS + 1) }),
        '2026-03-11',
      ),
    );
  });

  it('lets the owner compute stored sales again, and nobody delete them', async () => {
    await seedSales();
    await assertSucceeds(storeSales(as(OWNER), salesDoc(OWNER)));
    await assertFails(deleteDoc(doc(as(OWNER), salesPath(A, PAST_DAY))));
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
    // The rule adds 29 hours to the UTC midnight of the day: 24 + 5 (Peru is UTC−5).
    expect(dayEndOf(PAST_DAY).getTime()).toBe(Date.UTC(2026, 2, 10) + 29 * 60 * 60 * 1000);
  });
});
