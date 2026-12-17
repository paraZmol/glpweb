import { onTimePercent } from '../../domain/reports/delivery-stats';
import type { DriverRating } from '../../domain/reports/ratings';
import type { DriverSales } from '../../domain/reports/sales';
import type { Report } from './load-report';

// One row per driver of the report (PLAN 8.1): the operation for the owner and the dispatcher,
// and the money only when the report carries it (the owner's).

/** Said instead of a name the staff list no longer has (a member who left). */
export const UNKNOWN_DRIVER = 'Alguien que ya no está en el personal';

export interface DriverRow {
  uid: string;
  name: string;
  delivered: number;
  units: number;
  averageMinutes: number | null;
  medianMinutes: number | null;
  onTimePercent: number | null;
  rating: DriverRating | null;
  /** Null for the dispatcher. */
  sales: DriverSales | null;
}

/**
 * Every driver who delivered or was rated in the range, most deliveries first, then by name.
 * `names` by uid (the staff list).
 */
export function driverRowsOf(report: Report, names: ReadonlyMap<string, string>): DriverRow[] {
  const { drivers } = report.operation;
  const uids = new Set([...Object.keys(drivers), ...Object.keys(report.ratings)]);
  const rows = [...uids].map((uid): DriverRow => {
    const operation = drivers[uid];
    return {
      uid,
      name: names.get(uid) ?? UNKNOWN_DRIVER,
      delivered: operation?.delivered ?? 0,
      units: operation?.units ?? 0,
      averageMinutes: operation?.averageMinutes ?? null,
      medianMinutes: operation?.medianMinutes ?? null,
      onTimePercent: operation ? onTimePercent(operation) : null,
      rating: report.ratings[uid] ?? null,
      sales: report.sales ? (report.sales.drivers[uid] ?? null) : null,
    };
  });
  return rows.sort((a, b) => b.delivered - a.delivered || a.name.localeCompare(b.name, 'es'));
}
