import type { DeliveryRating } from '../orders/rating';

// The average rating of each driver (PLAN 8.1; pending from 4.6): how the customers rated the
// people who brought the gas, without who gave each rating. Never stored in a summary: whoever
// made a delivery does not read its rating, also once it is the owner or the dispatcher (user,
// 2026-12-14), and the rules already leave those out of the query that feeds this.

const ONE_DECIMAL = 10;

export interface DriverRating {
  count: number;
  /** Average score with one decimal: 4.3. */
  averageScore: number;
}

/** By driver uid. */
export function ratingsByDriver(
  ratings: readonly Pick<DeliveryRating, 'driverUid' | 'score'>[],
): Record<string, DriverRating> {
  const sums = new Map<string, { count: number; total: number }>();
  for (const { driverUid, score } of ratings) {
    const sum = sums.get(driverUid) ?? { count: 0, total: 0 };
    sums.set(driverUid, { count: sum.count + 1, total: sum.total + score });
  }
  return Object.fromEntries(
    [...sums].map(([uid, { count, total }]) => [
      uid,
      { count, averageScore: Math.round((total * ONE_DECIMAL) / count) / ONE_DECIMAL },
    ]),
  );
}
