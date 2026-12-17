import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  type Query,
  query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ORDERS_QUERY_LIMIT } from '../domain/orders/constants';
import type { Order } from '../domain/orders/order';
import type { DeliveryRating } from '../domain/orders/rating';
import { DAY_SUMMARY_VERSION, MAX_REPORT_RANGE_DAYS } from '../domain/reports/constants';
import { encodeDrivers } from '../domain/reports/driver-codec';
import type { DayOperation } from '../domain/reports/operations';
import type { ReportRange } from '../domain/reports/range';
import type { DaySales } from '../domain/reports/sales';
import type { StoredSummary } from '../domain/reports/trust';
import type { Shift } from '../domain/shifts/shift';
import { InvalidInputError } from '../domain/tenancy/errors';
import { deliveryRatingConverter, orderConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { paths } from './paths';
import { dayOperationConverter, daySalesConverter } from './report-converters';
import { shiftConverter } from './shift-converters';

// The reports (PLAN 8.1–8.2, §11 2026-12-16): read on demand, never listened to. Every query has
// a date filter and a limit; the long reads go page by page (the rules cap a page at 50) up to a
// cap, and say when the cap left something out.

/** Rows of one page: the rules cap orders, shifts and ratings at 50. */
const PAGE = ORDERS_QUERY_LIMIT;

/** What a capped read brought, and whether the cap left documents out. */
export interface CappedRead<T> {
  items: T[];
  truncated: boolean;
}

/** An instant range `[start, end)`. */
export interface Period {
  start: Date;
  end: Date;
}

async function readPages<T>(
  base: Query<T>,
  constraints: readonly QueryConstraint[],
  cap: number,
): Promise<CappedRead<T>> {
  const items: T[] = [];
  let after: QueryDocumentSnapshot<T> | undefined;
  for (;;) {
    const cursor = after ? [startAfter(after)] : [];
    const page = await getDocs(query(base, ...constraints, ...cursor, limit(PAGE)));
    for (const found of page.docs) {
      if (items.length === cap) return { items, truncated: true };
      items.push(found.data());
    }
    if (page.docs.length < PAGE) return { items, truncated: false };
    after = page.docs.at(-1);
  }
}

const createdWithin = (period: Period) => [
  where('createdAt', '>=', period.start),
  where('createdAt', '<', period.end),
  orderBy('createdAt'),
];

/**
 * The orders made in `period`, oldest first, up to `cap`. The owner and the dispatcher. Cost: one
 * read per order (one when there is none) plus 1 by the rules per page of 50. No index: a range
 * and an order on the same field.
 */
export function listOrdersMadeIn(
  d: string,
  period: Period,
  cap: number,
): Promise<CappedRead<Order>> {
  return guarded(() =>
    readPages(
      collection(db, paths.orders(d)).withConverter(orderConverter),
      createdWithin(period),
      cap,
    ),
  );
}

/**
 * The shifts opened in `period`, oldest first, up to `cap` (CSV of shifts, PLAN 8.2). The owner
 * and the dispatcher. Cost: one read per shift plus 1 by the rules per page.
 */
export function listShiftsOpenedIn(
  d: string,
  period: Period,
  cap: number,
): Promise<CappedRead<Shift>> {
  return guarded(() =>
    readPages(
      collection(db, paths.shifts(d)).withConverter(shiftConverter),
      createdWithin(period),
      cap,
    ),
  );
}

/**
 * The ratings given in `period`, up to `cap`, without those of the deliveries `readerUid` made
 * (the rules refuse a query that could bring them; user 2026-12-14). The owner and the
 * dispatcher. Cost: one read per rating plus 1 by the rules per page. Index: ratings (createdAt,
 * driverUid).
 */
export function listRatingsGivenIn(
  d: string,
  readerUid: string,
  period: Period,
  cap: number,
): Promise<CappedRead<DeliveryRating>> {
  return guarded(() =>
    readPages(
      collection(db, paths.ratings(d)).withConverter(deliveryRatingConverter),
      [where('driverUid', '!=', readerUid), ...createdWithin(period)],
      cap,
    ),
  );
}

const withinDays = (range: ReportRange) => [
  where('day', '>=', range.from),
  where('day', '<=', range.to),
  orderBy('day'),
  limit(MAX_REPORT_RANGE_DAYS),
];

const present = <T>(values: (T | null)[]): T[] => values.filter((value) => value !== null);

/**
 * The stored operation of the days of `range` (at most 31), oldest first, with who stored each; a
 * day without one, or with one of another version, is not in the list. The owner and the
 * dispatcher. Cost: one read per day stored (one when there is none) plus 1 by the rules.
 */
export function listDayOperations(
  d: string,
  range: ReportRange,
): Promise<StoredSummary<DayOperation>[]> {
  return guarded(async () => {
    const found = await getDocs(
      query(
        collection(db, paths.dailyOps(d)).withConverter(dayOperationConverter),
        ...withinDays(range),
      ),
    );
    return present(found.docs.map((day) => day.data()));
  });
}

/** The stored sales of the days of `range`, like `listDayOperations`. The owner only. */
export function listDaySales(d: string, range: ReportRange): Promise<StoredSummary<DaySales>[]> {
  return guarded(async () => {
    const found = await getDocs(
      query(
        collection(db, paths.dailySales(d)).withConverter(daySalesConverter),
        ...withinDays(range),
      ),
    );
    return present(found.docs.map((day) => day.data()));
  });
}

/** The summaries of one closed day to store; null for one not to write. */
export interface DaySummaries {
  operation: DayOperation | null;
  sales: DaySales | null;
}

/** The operation as stored: its drivers as one checked text (`encodeDrivers`). */
function storedOperation(operation: DayOperation) {
  const drivers = encodeDrivers(operation.drivers);
  if (drivers === null) throw new InvalidInputError([{ field: 'drivers', code: 'invalid' }]);
  return { ...operation, drivers };
}

/**
 * Stores the summaries of a closed day in one batch, signed by `byUid` (PLAN §11, 2026-12-16).
 * The owner stores both together; the dispatcher only an operation not stored yet. The rules want
 * the day over in Peru, within `MAX_SUMMARY_AGE_DAYS` and after the founding, the distributor
 * writable, and let the owner store again what it stored itself only after
 * `SUMMARY_REWRITE_MIN_MINUTES`. `InvalidInputError` when the drivers cannot be written. Cost:
 * 1–2 writes; the rules add 2 lookups per document (member, control).
 */
export function storeDaySummaries(
  d: string,
  byUid: string,
  summaries: DaySummaries,
): Promise<void> {
  return guarded(async () => {
    const batch = writeBatch(db);
    const signature = {
      version: DAY_SUMMARY_VERSION,
      computedBy: byUid,
      computedAt: serverTimestamp(),
    };
    const { operation, sales } = summaries;
    if (operation) {
      const stored = { ...storedOperation(operation), ...signature };
      batch.set(doc(db, paths.dailyOp(d, operation.day)), stored);
    }
    if (sales) batch.set(doc(db, paths.dailySale(d, sales.day)), { ...sales, ...signature });
    await batch.commit();
  });
}
