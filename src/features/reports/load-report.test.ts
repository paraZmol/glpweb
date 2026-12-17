// PLAN 8.1, §11 2026-12-16: the report reads stored summaries first, computes the days without
// them from their orders and stores a day once it is closed; the dispatcher gets no money and a
// driver no report at all.
import { describe, expect, it, vi } from 'vitest';
import type { CappedRead, DaySummaries, Period } from '../../data/reports-repo';
import type { Order } from '../../domain/orders/order';
import type { DeliveryRating } from '../../domain/orders/rating';
import { ReportRangeError } from '../../domain/reports/errors';
import { type DayOperation, summarizeOperation } from '../../domain/reports/operations';
import { reportDayOf } from '../../domain/reports/report-day';
import { type DaySales, summarizeSales } from '../../domain/reports/sales';
import { delivered, order } from '../../domain/reports/test-fixtures';
import type { StoredSummary } from '../../domain/reports/trust';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { loadReport, type ReportRequest, type ReportSource } from './load-report';

/** 2026-12-12 at 10:00 a. m. in Peru. */
const NOW = new Date('2026-12-12T15:00:00Z');
const RANGE = { from: '2026-12-10', to: '2026-12-12' };

interface Fake {
  ops?: StoredSummary<DayOperation>[];
  sales?: StoredSummary<DaySales>[];
  ordersByDay?: Record<string, Order[]>;
  truncatedDays?: string[];
  ratings?: DeliveryRating[];
  failStore?: boolean;
}

function fakeSource(fake: Fake) {
  const stored: DaySummaries[] = [];
  const orderReads: string[] = [];
  const source: ReportSource = {
    listDayOperations: async () => fake.ops ?? [],
    listDaySales: vi.fn(async () => fake.sales ?? []),
    listOrdersMadeIn: async (_d: string, period: Period): Promise<CappedRead<Order>> => {
      const day = reportDayOf(period.start);
      orderReads.push(day);
      return {
        items: fake.ordersByDay?.[day] ?? [],
        truncated: fake.truncatedDays?.includes(day) ?? false,
      };
    },
    listRatingsGivenIn: async () => ({ items: fake.ratings ?? [], truncated: false }),
    storeDaySummaries: async (_d, _uid, summaries) => {
      if (fake.failStore) throw new PermissionDeniedError();
      stored.push(summaries);
    },
  };
  return { source, stored, orderReads };
}

const request = (change: Partial<ReportRequest> = {}): ReportRequest => ({
  distributorId: 'dist-a',
  role: 'owner',
  uid: 'owner-a',
  currency: 'PEN',
  range: RANGE,
  now: NOW,
  ...change,
});

const storedOps = (by: string, orders: Order[], day = '2026-12-10') => ({
  ...summarizeOperation(day, orders),
  computedBy: by,
});
const storedSales = (by: string, orders: Order[], day = '2026-12-10') => ({
  ...summarizeSales(day, 'PEN', orders),
  computedBy: by,
});

const DAY_10 = [
  delivered(20),
  order({ status: 'cancelled', cancellation: { reason: 'duplicate' } }),
];

describe('loadReport', () => {
  it('reads stored days without reading their orders', async () => {
    const fake = fakeSource({
      ops: [storedOps('owner-a', DAY_10)],
      sales: [storedSales('owner-a', DAY_10)],
    });
    const report = await loadReport(request(), fake.source);
    expect(fake.orderReads).toEqual(['2026-12-11', '2026-12-12']);
    expect(report.operation.orders).toBe(2);
    expect(report.sales?.totalCents).toBe(5200);
  });

  it('stores a closed day computed from its orders, operation and sales', async () => {
    const fake = fakeSource({ ordersByDay: { '2026-12-10': DAY_10 } });
    await loadReport(request(), fake.source);
    // The 10th and the 11th are over and final; the 12th is today.
    expect(fake.stored.map((s) => [s.operation?.day, s.sales?.day])).toEqual([
      ['2026-12-10', '2026-12-10'],
      ['2026-12-11', '2026-12-11'],
    ]);
  });

  it('never stores today, and says it is open', async () => {
    const fake = fakeSource({ ordersByDay: { '2026-12-12': [delivered(10)] } });
    const report = await loadReport(
      request({ range: { from: '2026-12-12', to: '2026-12-12' } }),
      fake.source,
    );
    expect(fake.stored).toEqual([]);
    expect(report.openDays).toEqual(['2026-12-12']);
    expect(report.operation.byStatus.delivered).toBe(1);
  });

  it('does not store a past day with an order still in progress', async () => {
    const fake = fakeSource({ ordersByDay: { '2026-12-10': [order({ status: 'onTheWay' })] } });
    const report = await loadReport(request(), fake.source);
    expect(fake.stored.map((s) => s.operation?.day)).toEqual(['2026-12-11']);
    expect(report.openDays).toEqual(['2026-12-10', '2026-12-12']);
  });

  it('does not store a day the cap left incomplete, and says so', async () => {
    const fake = fakeSource({ truncatedDays: ['2026-12-10'] });
    const report = await loadReport(request(), fake.source);
    expect(fake.stored.map((s) => s.operation?.day)).toEqual(['2026-12-11']);
    expect(report.truncatedDays).toEqual(['2026-12-10']);
  });

  // Security review 2026-12-16: an operation the owner did not store with the sales is not
  // believed by the owner's app; it computes the day again and stores operation and sales.
  it.each([
    ['without sales', [storedOps('dispatcher-a', [delivered(5)])], []],
    [
      'with sales of another account',
      [storedOps('dispatcher-a', [delivered(5)])],
      [storedSales('owner-a', DAY_10)],
    ],
  ])('computes again and stores as a pair an operation stored %s', async (_label, ops, sales) => {
    const fake = fakeSource({ ops, sales, ordersByDay: { '2026-12-10': DAY_10 } });
    const report = await loadReport(
      request({ range: { from: '2026-12-10', to: '2026-12-10' } }),
      fake.source,
    );
    expect(fake.orderReads).toEqual(['2026-12-10']);
    expect(report.operation.orders).toBe(2);
    expect(fake.stored).toEqual([
      {
        operation: summarizeOperation('2026-12-10', DAY_10),
        sales: summarizeSales('2026-12-10', 'PEN', DAY_10),
      },
    ]);
  });

  it('lets the dispatcher read a stored operation and store nothing over it', async () => {
    const fake = fakeSource({ ops: [storedOps('owner-a', DAY_10)] });
    const report = await loadReport(
      request({
        role: 'dispatcher',
        uid: 'dispatcher-a',
        range: { from: '2026-12-10', to: '2026-12-10' },
      }),
      fake.source,
    );
    expect(fake.orderReads).toEqual([]);
    expect(fake.stored).toEqual([]);
    expect(report.operation.orders).toBe(2);
  });

  it('does not store a closed day older than the window of the rules', async () => {
    const fake = fakeSource({});
    await loadReport(request({ range: { from: '2025-11-01', to: '2025-11-01' } }), fake.source);
    expect(fake.orderReads).toEqual(['2025-11-01']);
    expect(fake.stored).toEqual([]);
  });

  it('still answers when storing is refused', async () => {
    const fake = fakeSource({ ordersByDay: { '2026-12-10': DAY_10 }, failStore: true });
    await expect(loadReport(request(), fake.source)).resolves.toMatchObject({
      operation: { orders: 2 },
    });
  });

  it('gives the dispatcher the operation, no money, and stores no sales', async () => {
    const fake = fakeSource({ ordersByDay: { '2026-12-10': DAY_10 } });
    const report = await loadReport(
      request({ role: 'dispatcher', uid: 'dispatcher-a' }),
      fake.source,
    );
    expect(report.sales).toBeNull();
    expect(fake.source.listDaySales).not.toHaveBeenCalled();
    expect(fake.stored.every((s) => s.sales === null)).toBe(true);
    expect(report.operation.orders).toBe(2);
  });

  it('refuses a driver', async () => {
    const fake = fakeSource({});
    await expect(
      loadReport(request({ role: 'driver', uid: 'driver-a' }), fake.source),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('refuses a range of more than 31 days', async () => {
    const fake = fakeSource({});
    await expect(
      loadReport(request({ range: { from: '2026-11-01', to: '2026-12-12' } }), fake.source),
    ).rejects.toEqual(new ReportRangeError('tooLong'));
  });

  it('averages the ratings by driver', async () => {
    const at = NOW;
    const fake = fakeSource({
      ratings: [
        { orderId: 'o1', customerUid: 'c1', driverUid: 'driver-1', score: 5, createdAt: at },
        { orderId: 'o2', customerUid: 'c2', driverUid: 'driver-1', score: 4, createdAt: at },
      ],
    });
    const report = await loadReport(request(), fake.source);
    expect(report.ratings).toEqual({ 'driver-1': { count: 2, averageScore: 4.5 } });
  });
});
