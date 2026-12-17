// PLAN 8.1–8.2, §11 2026-12-16: the reports against the emulators. The seed made every order of
// A on 2025-12-01 (Peru): two still in progress (so that day stays open), three delivered. The
// quiet day is a closed day of the last weeks with no order: a summary is only stored within 400
// days and after the founding of the distributor (2025-12-01), so it moves with the clock.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { summarizeOperation } from '../domain/reports/operations';
import { addDays, dayEndOf, dayStartOf, reportDayOf } from '../domain/reports/report-day';
import { summarizeSales } from '../domain/reports/sales';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { exportOrdersCsv, exportShiftsCsv } from '../features/reports/export-csv';
import { loadReport, type ReportRequest } from '../features/reports/load-report';
import { signOutSession } from './auth-repo';
import { rateDelivery } from './ratings-repo';
import {
  listDayOperations,
  listDaySales,
  listOrdersMadeIn,
  listRatingsGivenIn,
  storeDaySummaries,
} from './reports-repo';

const { a: A } = SEED_DISTRIBUTORS;
const { ownerA, dispatcherA, driverA, ownerB, customer } = SEED_USERS;
const SEED_DAY = '2025-12-01';
const QUIET_DAY = addDays(reportDayOf(new Date()), -20);
const SEED_RANGE = { from: SEED_DAY, to: SEED_DAY };
const QUIET_RANGE = { from: QUIET_DAY, to: QUIET_DAY };
const SEED_PERIOD = { start: dayStartOf(SEED_DAY), end: dayEndOf(SEED_DAY) };

const asOwner = (change: Partial<ReportRequest> = {}): ReportRequest => ({
  distributorId: A.id,
  role: 'owner',
  uid: ownerA.uid,
  currency: 'PEN',
  range: SEED_RANGE,
  now: new Date(),
  ...change,
});

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('the report of the owner', () => {
  it('computes an open day without storing it, and stores a closed one', async () => {
    await signInAs(ownerA);
    const report = await loadReport(asOwner());

    expect(report.operation.orders).toBe(5);
    expect(report.operation.byStatus).toMatchObject({ delivered: 3, pending: 1, assigned: 1 });
    expect(report.sales?.delivered).toBe(3);
    expect(report.openDays).toEqual([SEED_DAY]);
    expect(await listDayOperations(A.id, SEED_RANGE)).toEqual([]);
    expect(await listDaySales(A.id, SEED_RANGE)).toEqual([]);

    expect((await loadReport(asOwner({ range: QUIET_RANGE }))).openDays).toEqual([]);
    expect((await listDayOperations(A.id, QUIET_RANGE)).map((day) => day.day)).toEqual([QUIET_DAY]);
    expect((await listDaySales(A.id, QUIET_RANGE)).map((day) => day.day)).toEqual([QUIET_DAY]);
  });

  it('reads the orders of a day page by page up to the cap', async () => {
    await signInAs(ownerA);
    expect(await listOrdersMadeIn(A.id, SEED_PERIOD, 2)).toMatchObject({ truncated: true });
    const all = await listOrdersMadeIn(A.id, SEED_PERIOD, 100);
    expect(all.items).toHaveLength(5);
    expect(all.truncated).toBe(false);
  });

  it('cannot store a day that is not over', async () => {
    await signInAs(ownerA);
    const today = reportDayOf(new Date());
    await expect(
      storeDaySummaries(A.id, ownerA.uid, {
        operation: summarizeOperation(today, []),
        sales: summarizeSales(today, 'PEN', []),
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('exports the orders and the shifts of the seed day', async () => {
    await signInAs(ownerA);
    const request = { ...asOwner(), range: { from: SEED_DAY, to: SEED_DAY } };
    const orders = await exportOrdersCsv(request, new Map([[driverA.uid, driverA.displayName]]));
    expect(orders.rows).toBe(5);
    expect(orders.content).toContain(SEED_ORDER_IDS.deliveredA);
    expect(orders.content).toContain(driverA.displayName);
    const shifts = await exportShiftsCsv(request);
    expect(shifts.rows).toBeGreaterThan(0);
  });

  it('reads the ratings of a period, never those of its own deliveries', async () => {
    await signInAs(customer);
    await rateDelivery(A.id, SEED_ORDER_IDS.deliveredA, { uid: customer.uid, role: 'customer' }, 4);
    const now = new Date();
    const period = {
      start: dayStartOf(addDays(reportDayOf(now), -1)),
      end: dayEndOf(reportDayOf(now)),
    };

    await signInAs(ownerA);
    const ratings = await listRatingsGivenIn(A.id, ownerA.uid, period, 50);
    expect(ratings.items.map((rating) => [rating.driverUid, rating.score])).toEqual([
      [driverA.uid, 4],
    ]);
  });
});

describe('the report of the dispatcher', () => {
  it('has the operation and no money, and stores only the operation', async () => {
    await signInAs(dispatcherA);
    const report = await loadReport(asOwner({ role: 'dispatcher', uid: dispatcherA.uid }));

    expect(report.sales).toBeNull();
    expect(report.operation.orders).toBe(5);
    await loadReport(asOwner({ role: 'dispatcher', uid: dispatcherA.uid, range: QUIET_RANGE }));
    expect((await listDayOperations(A.id, QUIET_RANGE)).map((day) => day.day)).toEqual([QUIET_DAY]);
    await expect(listDaySales(A.id, QUIET_RANGE)).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('cannot export a CSV', async () => {
    await signInAs(dispatcherA);
    await expect(
      exportOrdersCsv(asOwner({ role: 'dispatcher' }), new Map()),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('who reads nothing', () => {
  it('refuses a driver the summaries and the orders of a day', async () => {
    await signInAs(driverA);
    await expect(listDayOperations(A.id, QUIET_RANGE)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(listDaySales(A.id, QUIET_RANGE)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(listOrdersMadeIn(A.id, SEED_PERIOD, 50)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('refuses the owner of another distributor', async () => {
    await signInAs(ownerA);
    await loadReport(asOwner());
    await signInAs(ownerB);
    await expect(listDayOperations(A.id, QUIET_RANGE)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(listDaySales(A.id, QUIET_RANGE)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(
      loadReport(asOwner({ distributorId: A.id, uid: ownerB.uid })),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
