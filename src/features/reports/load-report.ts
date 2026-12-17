import {
  type CappedRead,
  type DaySummaries,
  listDayOperations,
  listDaySales,
  listOrdersMadeIn,
  listRatingsGivenIn,
  type Period,
  storeDaySummaries,
} from '../../data/reports-repo';
import type { Order } from '../../domain/orders/order';
import type { DeliveryRating } from '../../domain/orders/rating';
import { isDayClosed, isWithinSummaryWindow } from '../../domain/reports/closure';
import { MAX_ORDERS_PER_REPORT_DAY, MAX_REPORT_RATINGS } from '../../domain/reports/constants';
import { ReportRangeError } from '../../domain/reports/errors';
import {
  type DayOperation,
  mergeOperation,
  type OperationReport,
  summarizeOperation,
} from '../../domain/reports/operations';
import { canReadReports, canReadSales } from '../../domain/reports/permissions';
import { type ReportRange, reportRangeIssue } from '../../domain/reports/range';
import { type DriverRating, ratingsByDriver } from '../../domain/reports/ratings';
import { dayEndOf, daysOf, dayStartOf, type ReportDay } from '../../domain/reports/report-day';
import {
  type DaySales,
  mergeSales,
  type SalesReport,
  summarizeSales,
} from '../../domain/reports/sales';
import { isTrustedPair, type StoredSummary } from '../../domain/reports/trust';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import type { MemberRole } from '../../domain/tenancy/types';

// The report of a range of days (PLAN 8.1, §11 2026-12-16). Stored summaries are read first (one
// read per day); each day without them is computed from its orders, and stored when it is closed
// (over in Peru, every order final, none left out by the cap), so it is paid for only once. The
// owner's app takes a stored day only when one account stored both its operation and its sales
// (`isTrustedPair`); anything else it computes again and stores as a pair.

export interface ReportRequest {
  distributorId: string;
  /** Who asks: its role decides whether money comes back; its uid signs what is stored. */
  role: MemberRole;
  uid: string;
  /** The distributor's currency (`PEN`). */
  currency: string;
  range: ReportRange;
  now: Date;
}

export interface Report {
  range: ReportRange;
  operation: OperationReport;
  /** Null for anyone but the owner (glp-domain §6.14). */
  sales: SalesReport | null;
  /** Average rating by driver uid, without the deliveries of whoever asks (user, 2026-12-14). */
  ratings: Record<string, DriverRating>;
  ratingsTruncated: boolean;
  /** Days computed from their orders because they are not closed yet (today, an order alive). */
  openDays: ReportDay[];
  /** Days with more orders than `MAX_ORDERS_PER_REPORT_DAY`: their figures are incomplete. */
  truncatedDays: ReportDay[];
}

/** The reads and writes the report needs; replaced in the unit tests. */
export interface ReportSource {
  listDayOperations: (d: string, range: ReportRange) => Promise<StoredSummary<DayOperation>[]>;
  listDaySales: (d: string, range: ReportRange) => Promise<StoredSummary<DaySales>[]>;
  listOrdersMadeIn: (d: string, period: Period, cap: number) => Promise<CappedRead<Order>>;
  listRatingsGivenIn: (
    d: string,
    readerUid: string,
    period: Period,
    cap: number,
  ) => Promise<CappedRead<DeliveryRating>>;
  storeDaySummaries: (d: string, byUid: string, summaries: DaySummaries) => Promise<void>;
}

const FIRESTORE_SOURCE: ReportSource = {
  listDayOperations,
  listDaySales,
  listOrdersMadeIn,
  listRatingsGivenIn,
  storeDaySummaries,
};

interface ComputedDay {
  operation: DayOperation;
  sales: DaySales | null;
  isClosed: boolean;
  isTruncated: boolean;
}

async function computeDay(
  request: ReportRequest,
  day: ReportDay,
  source: ReportSource,
): Promise<ComputedDay> {
  const period = { start: dayStartOf(day), end: dayEndOf(day) };
  const { items, truncated } = await source.listOrdersMadeIn(
    request.distributorId,
    period,
    MAX_ORDERS_PER_REPORT_DAY,
  );
  return {
    operation: summarizeOperation(day, items),
    sales: canReadSales(request.role) ? summarizeSales(day, request.currency, items) : null,
    isClosed: isDayClosed(day, items, truncated, request.now),
    isTruncated: truncated,
  };
}

/**
 * Stores a closed day within the window: the owner the operation and the sales together, in one
 * batch under its uid (so its app can tell them from an operation stored by someone else:
 * `isTrustedPair`); the dispatcher only the operation, and only when none is stored. A refusal (a
 * read-only distributor, a summary stored within the hour, a dispatcher racing the owner) only
 * means the next opening computes it again: the report is still right.
 */
async function storeDay(
  request: ReportRequest,
  computed: ComputedDay,
  source: ReportSource,
): Promise<void> {
  if (!computed.isClosed || !isWithinSummaryWindow(computed.operation.day, request.now)) return;
  const summaries: DaySummaries = { operation: computed.operation, sales: computed.sales };
  await source.storeDaySummaries(request.distributorId, request.uid, summaries).catch(() => {});
}

interface Gathered {
  operations: DayOperation[];
  sales: DaySales[];
  openDays: ReportDay[];
  truncatedDays: ReportDay[];
}

interface StoredDays {
  operations: Map<ReportDay, StoredSummary<DayOperation>>;
  sales: Map<ReportDay, StoredSummary<DaySales>>;
}

async function readStoredDays(request: ReportRequest, source: ReportSource): Promise<StoredDays> {
  const d = request.distributorId;
  const [operations, sales] = await Promise.all([
    source.listDayOperations(d, request.range),
    canReadSales(request.role) ? source.listDaySales(d, request.range) : Promise.resolve([]),
  ]);
  return {
    operations: new Map(operations.map((day) => [day.day, day])),
    sales: new Map(sales.map((day) => [day.day, day])),
  };
}

/**
 * The stored summaries of `day` this reader takes as they are, or null to compute the day again:
 * the owner a pair stored by one account; the dispatcher any stored operation.
 */
function storedDay(
  request: ReportRequest,
  stored: StoredDays,
  day: ReportDay,
): { operation: DayOperation; sales: DaySales | null } | null {
  const operation = stored.operations.get(day);
  if (!canReadSales(request.role)) return operation ? { operation, sales: null } : null;
  const sales = stored.sales.get(day);
  return isTrustedPair(operation, sales) && operation && sales ? { operation, sales } : null;
}

async function gatherDays(request: ReportRequest, source: ReportSource): Promise<Gathered> {
  const stored = await readStoredDays(request, source);
  const gathered: Gathered = { operations: [], sales: [], openDays: [], truncatedDays: [] };
  for (const day of daysOf(request.range.from, request.range.to)) {
    const kept = storedDay(request, stored, day);
    const computed = kept ? null : await computeDay(request, day, source);
    const summary = kept ?? computed;
    if (!summary) continue;
    gathered.operations.push(summary.operation);
    if (summary.sales) gathered.sales.push(summary.sales);
    if (!computed) continue;
    if (computed.isTruncated) gathered.truncatedDays.push(day);
    if (!computed.isClosed) gathered.openDays.push(day);
    const isMissing = canReadSales(request.role) || !stored.operations.has(day);
    if (isMissing) await storeDay(request, computed, source);
  }
  return gathered;
}

/**
 * The report of `request.range` for the owner (operation and money) or the dispatcher (operation
 * only). Throws `PermissionDeniedError` for a driver, `ReportRangeError` for a range that is not
 * valid, and the data errors of the repositories. Cost: see `docs/PLAN.md` §11 (2026-12-16) —
 * one read per stored day, one per order of each day not stored yet, one per rating.
 */
export async function loadReport(
  request: ReportRequest,
  source: ReportSource = FIRESTORE_SOURCE,
): Promise<Report> {
  if (!canReadReports(request.role)) throw new PermissionDeniedError();
  const issue = reportRangeIssue(request.range, request.now);
  if (issue) throw new ReportRangeError(issue);
  const gathered = await gatherDays(request, source);
  const period = { start: dayStartOf(request.range.from), end: dayEndOf(request.range.to) };
  const ratings = await source.listRatingsGivenIn(
    request.distributorId,
    request.uid,
    period,
    MAX_REPORT_RATINGS,
  );
  return {
    range: request.range,
    operation: mergeOperation(gathered.operations),
    sales: canReadSales(request.role) ? mergeSales(request.currency, gathered.sales) : null,
    ratings: ratingsByDriver(ratings.items),
    ratingsTruncated: ratings.truncated,
    openDays: gathered.openDays,
    truncatedDays: gathered.truncatedDays,
  };
}
