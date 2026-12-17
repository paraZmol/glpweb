// rules-breaker, phase 8: a modified client against the day summaries of the reports
// (dailyOps, dailySales; PLAN 8.1, §11 2026-12-16). What day-summaries.rules.test.ts does not
// already cover: calendar days that do not exist, the exact edges of the window and of the
// founding, collection-group and unbounded queries, a read-only distributor rewriting, the
// dispatcher sneaking the sales into its batch, more drivers than the cap in the text, and what a
// text near the length cap costs the rules.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DAY_SUMMARY_VERSION, MAX_SUMMARY_DRIVERS } from '../../src/domain/reports/constants';
import { WAIT_BANDS } from '../../src/domain/reports/delivery-stats';
import { encodeDrivers, MAX_DRIVERS_TEXT_LENGTH } from '../../src/domain/reports/driver-codec';
import { summarizeOperation } from '../../src/domain/reports/operations';
import { addDays, dayEndOf, reportDayOf } from '../../src/domain/reports/report-day';
import { summarizeSales } from '../../src/domain/reports/sales';
import { delivered } from '../../src/domain/reports/test-fixtures';
import {
  createEnv,
  type Db,
  seedDoc,
  seededControlDoc,
  seedWorld,
  verified,
  WORLD,
} from './helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const SUSPENDED = WORLD.suspended.d;
const OWNER = 'owner-a';
const DISPATCHER = 'dispatcher-a';
const TODAY = reportDayOf(new Date());
const PAST_DAY = addDays(TODAY, -30);
const ORDERS = [delivered(20), delivered(40, 'driver-2')];
const as = (uid: string) => verified(env, uid);
const opsPath = (d: string, day: string) => `distributors/${d}/dailyOps/${day}`;
const salesPath = (d: string, day: string) => `distributors/${d}/dailySales/${day}`;
const HOURS_AGO = (hours: number) => Timestamp.fromMillis(Date.now() - hours * 60 * 60 * 1000);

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

function salesDoc(by: string, day = PAST_DAY) {
  return {
    ...summarizeSales(day, 'PEN', ORDERS),
    version: DAY_SUMMARY_VERSION,
    computedBy: by,
    computedAt: serverTimestamp(),
  };
}

const storeOps = (db: Db, data: Record<string, unknown>, day = PAST_DAY, d = A) =>
  setDoc(doc(db, opsPath(d, day)), data);

const foundedAt = (createdAt: Timestamp) =>
  seedDoc(
    env,
    `distributors/${A}/private/control`,
    seededControlDoc(OWNER, { slug: WORLD.a.slug, createdAt }),
  );

/** `count` drivers of the shortest entry the pattern takes (60 characters each). */
const shortEntries = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `${i.toString(36)}:${Array.from({ length: WAIT_BANDS + 4 }, () => '0').join(',')};`,
  ).join('');

/** Days `AAAA-MM-31` of short months, and 29 or 30 of February, inside the last 390 days. */
function daysThatDoNotExist(): string[] {
  const found = new Set<string>();
  for (let back = 1; back <= 390; back += 1) {
    const [year, month] = addDays(TODAY, -back).split('-');
    const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    for (let day = lastDay + 1; day <= 31; day += 1) found.add(`${year}-${month}-${day}`);
  }
  return [...found];
}

beforeAll(async () => {
  env = await createEnv('attack-day-summaries');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await foundedAt(Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')));
});

describe('days of the calendar that do not exist', () => {
  it('finds some inside the window', () => {
    expect(daysThatDoNotExist().length).toBeGreaterThanOrEqual(5);
  });

  // A second id for a real day (2026-04-31 rolling over to May 1) would let a summary count a
  // day twice in a range read by `day`.
  it.each(daysThatDoNotExist())('refuses storing the operation of %s', async (day) => {
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day), day));
    await assertFails(setDoc(doc(as(OWNER), salesPath(A, day)), salesDoc(OWNER, day)));
  });
});

describe('the edges of the window and of the founding', () => {
  it('takes the day that started 399 days ago and refuses the one of 400', async () => {
    const young = addDays(TODAY, -399);
    const old = addDays(TODAY, -400);
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, young), young));
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, old), old));
  });

  it('refuses a day that ended at the founding instant and takes it a millisecond earlier', async () => {
    const day = addDays(TODAY, -10);
    await foundedAt(Timestamp.fromDate(dayEndOf(day)));
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day), day));
    await foundedAt(Timestamp.fromMillis(dayEndOf(day).getTime() - 1));
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, day), day));
  });
});

describe('queries a modified client may try', () => {
  beforeEach(async () => {
    await seedDoc(env, opsPath(A, PAST_DAY), { ...opsDoc(OWNER), computedAt: HOURS_AGO(2) });
    await seedDoc(env, salesPath(A, PAST_DAY), { ...salesDoc(OWNER), computedAt: HOURS_AGO(2) });
  });

  it.each([
    [OWNER, 'dailyOps'],
    [OWNER, 'dailySales'],
    [DISPATCHER, 'dailyOps'],
    ['owner-b', 'dailyOps'],
  ])('refuses %s a collection-group query of %s', async (uid, id) => {
    await assertFails(getDocs(query(collectionGroup(as(uid), id), limit(5))));
    await assertFails(
      getDocs(query(collectionGroup(as(uid), id), where('day', '==', PAST_DAY), limit(5))),
    );
  });

  it.each([
    [OWNER, 'dailyOps'],
    [OWNER, 'dailySales'],
    [DISPATCHER, 'dailyOps'],
  ])('refuses %s listing %s without a limit', async (uid, id) => {
    await assertFails(getDocs(collection(as(uid), `distributors/${A}/${id}`)));
  });
});

describe('writes the rules must refuse', () => {
  it('refuses the owner of a suspended distributor rewriting a day stored hours ago', async () => {
    await seedDoc(env, opsPath(SUSPENDED, PAST_DAY), {
      ...opsDoc('owner-suspended'),
      computedAt: HOURS_AGO(2),
    });
    await assertFails(
      storeOps(as('owner-suspended'), opsDoc('owner-suspended'), PAST_DAY, SUSPENDED),
    );
  });

  it('refuses the dispatcher storing the sales inside the batch of its operation', async () => {
    const db = as(DISPATCHER);
    const batch = writeBatch(db);
    batch.set(doc(db, opsPath(A, PAST_DAY)), opsDoc(DISPATCHER));
    batch.set(doc(db, salesPath(A, PAST_DAY)), salesDoc(DISPATCHER));
    await assertFails(batch.commit());
  });

  it('refuses the dispatcher deleting an operation, even one it stored', async () => {
    await seedDoc(env, opsPath(A, PAST_DAY), { ...opsDoc(DISPATCHER), computedAt: HOURS_AGO(2) });
    await assertFails(deleteDoc(doc(as(DISPATCHER), opsPath(A, PAST_DAY))));
  });

  it('refuses the dispatcher storing again the operation it stored itself', async () => {
    await seedDoc(env, opsPath(A, PAST_DAY), { ...opsDoc(DISPATCHER), computedAt: HOURS_AGO(2) });
    await assertFails(storeOps(as(DISPATCHER), opsDoc(DISPATCHER)));
  });

  // The pattern alone takes up to 700 of the shortest entries within the length cap; the app and
  // the comment of the rules promise at most 100 drivers.
  it(`takes ${MAX_SUMMARY_DRIVERS} drivers in the text and refuses one more`, async () => {
    const day = addDays(TODAY, -31);
    const many = shortEntries(700);
    expect(many.length).toBeLessThanOrEqual(MAX_DRIVERS_TEXT_LENGTH);
    await assertSucceeds(
      storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, { drivers: shortEntries(MAX_SUMMARY_DRIVERS) })),
    );
    const quiet = addDays(TODAY, -34);
    await assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, quiet, { drivers: '' }), quiet));
    await assertFails(
      storeOps(
        as(OWNER),
        opsDoc(OWNER, day, { drivers: shortEntries(MAX_SUMMARY_DRIVERS + 1) }),
        day,
      ),
    );
    await assertFails(storeOps(as(OWNER), opsDoc(OWNER, day, { drivers: many }), day));
  });
});

describe('what a text near the length cap costs the rules', () => {
  const longUid = (i: number) => String(i).padStart(128, 'u');
  const nines = Array.from({ length: WAIT_BANDS + 4 }, () => '9'.repeat(9)).join(',');
  const longest = Array.from(
    { length: MAX_SUMMARY_DRIVERS },
    (_, i) => `${longUid(i)}:${nines};`,
  ).join('');

  const timed = async (write: () => Promise<unknown>) => {
    const started = performance.now();
    await write();
    return performance.now() - started;
  };

  it('stores the longest valid text and refuses near-misses without a long evaluation', async () => {
    const ok = await timed(() =>
      assertSucceeds(storeOps(as(OWNER), opsDoc(OWNER, PAST_DAY, { drivers: longest }))),
    );
    const brokenTail = await timed(() =>
      assertFails(
        storeOps(
          as(OWNER),
          opsDoc(OWNER, addDays(TODAY, -32), { drivers: `${longest.slice(0, -1)}x` }),
          addDays(TODAY, -32),
        ),
      ),
    );
    const noColon = await timed(() =>
      assertFails(
        storeOps(
          as(OWNER),
          opsDoc(OWNER, addDays(TODAY, -33), { drivers: 'a'.repeat(MAX_DRIVERS_TEXT_LENGTH) }),
          addDays(TODAY, -33),
        ),
      ),
    );
    // The emulator answers each in well under the 10 s of a test; RE2 is linear.
    for (const ms of [ok, brokenTail, noColon]) expect(ms).toBeLessThan(3000);
  });
});
