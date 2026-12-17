import {
  type CappedRead,
  listOrdersMadeIn,
  listShiftsOpenedIn,
  type Period,
} from '../../data/reports-repo';
import { getSettlement } from '../../data/shift-settlement-repo';
import type { Order } from '../../domain/orders/order';
import { MAX_CSV_ORDERS, MAX_CSV_SHIFTS } from '../../domain/reports/constants';
import { toCsv } from '../../domain/reports/csv';
import { ReportRangeError } from '../../domain/reports/errors';
import { canExportCsv } from '../../domain/reports/permissions';
import { type ReportRange, reportRangeIssue } from '../../domain/reports/range';
import { dayEndOf, dayStartOf } from '../../domain/reports/report-day';
import type { ShiftSettlement } from '../../domain/shifts/settlement';
import type { Shift } from '../../domain/shifts/shift';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import type { MemberRole } from '../../domain/tenancy/types';
import { orderCsvHeader, orderCsvRow, shiftCsvHeader, shiftCsvRow } from './csv-rows';

// The CSV exports of the owner (PLAN 8.2, §11 2026-12-16): orders and shifts of up to 31 days,
// read on demand. The screen saves the file (`saveTextFile` in src/lib/save-text-file.ts).

/** Settlements read at once: a shift list of 500 is read in rounds, not all together. */
const SETTLEMENTS_AT_ONCE = 10;

export interface CsvFile {
  fileName: string;
  /** UTF-8 text with a byte order mark (`toCsv`). */
  content: string;
  rows: number;
  /** The cap left rows out: the file has the first `rows` only. */
  truncated: boolean;
}

export interface CsvRequest {
  distributorId: string;
  role: MemberRole;
  currency: string;
  range: ReportRange;
  now: Date;
}

/** The reads the exports need; replaced in the unit tests. */
export interface CsvSource {
  listOrdersMadeIn: (d: string, period: Period, cap: number) => Promise<CappedRead<Order>>;
  listShiftsOpenedIn: (d: string, period: Period, cap: number) => Promise<CappedRead<Shift>>;
  getSettlement: (d: string, shiftId: string) => Promise<ShiftSettlement | null>;
}

const FIRESTORE_SOURCE: CsvSource = { listOrdersMadeIn, listShiftsOpenedIn, getSettlement };

function periodOf(request: CsvRequest): Period {
  if (!canExportCsv(request.role)) throw new PermissionDeniedError();
  const issue = reportRangeIssue(request.range, request.now);
  if (issue) throw new ReportRangeError(issue);
  return { start: dayStartOf(request.range.from), end: dayEndOf(request.range.to) };
}

const fileNameOf = (kind: string, range: ReportRange) =>
  range.from === range.to ? `${kind}-${range.from}.csv` : `${kind}-${range.from}-a-${range.to}.csv`;

/**
 * The orders made in the range, oldest first, as a CSV (no customer contact). The owner only:
 * `PermissionDeniedError` for anyone else, `ReportRangeError` for a range that is not valid.
 * `driverNames` by uid (the staff list). Cost: one read per order (up to 3 000) plus 1 by the
 * rules per page of 50.
 */
export async function exportOrdersCsv(
  request: CsvRequest,
  driverNames: ReadonlyMap<string, string>,
  source: CsvSource = FIRESTORE_SOURCE,
): Promise<CsvFile> {
  const period = periodOf(request);
  const { items, truncated } = await source.listOrdersMadeIn(
    request.distributorId,
    period,
    MAX_CSV_ORDERS,
  );
  const rows = items.map((order) => orderCsvRow(order, driverNames));
  return {
    fileName: fileNameOf('pedidos', request.range),
    content: toCsv(orderCsvHeader(request.currency), rows),
    rows: rows.length,
    truncated,
  };
}

async function settlementsOf(
  d: string,
  shifts: readonly Shift[],
  source: CsvSource,
): Promise<Map<string, ShiftSettlement>> {
  const settled = shifts.filter((shift) => shift.status === 'closed');
  const found = new Map<string, ShiftSettlement>();
  for (let start = 0; start < settled.length; start += SETTLEMENTS_AT_ONCE) {
    const round = settled.slice(start, start + SETTLEMENTS_AT_ONCE);
    const settlements = await Promise.all(round.map((shift) => source.getSettlement(d, shift.id)));
    for (const settlement of settlements) if (settlement) found.set(settlement.shiftId, settlement);
  }
  return found;
}

/**
 * The shifts opened in the range, oldest first, each with its settlement once settled. The owner
 * only (the settlement is the owner's: glp-domain §6.14). Cost: one read per shift (up to 500)
 * plus one per settled shift, plus 1 by the rules per page and per settlement.
 */
export async function exportShiftsCsv(
  request: CsvRequest,
  source: CsvSource = FIRESTORE_SOURCE,
): Promise<CsvFile> {
  const period = periodOf(request);
  const { items, truncated } = await source.listShiftsOpenedIn(
    request.distributorId,
    period,
    MAX_CSV_SHIFTS,
  );
  const settlements = await settlementsOf(request.distributorId, items, source);
  const rows = items.map((shift) => shiftCsvRow(shift, settlements.get(shift.id) ?? null));
  return {
    fileName: fileNameOf('jornadas', request.range),
    content: toCsv(shiftCsvHeader(request.currency), rows),
    rows: rows.length,
    truncated,
  };
}
