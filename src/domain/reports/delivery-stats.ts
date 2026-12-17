// Delivery times and punctuality (PLAN 8.1): from the order being made (`createdAt`) to it being
// delivered (`deliveredAt`), what the customer waited, against the minutes it was promised.

const HALF = 2;
const PERCENT = 100;

/** Figures of a set of deliveries; the times are null when there is none. */
export interface DeliveryStats {
  delivered: number;
  /** Delivered within the minutes promised. */
  onTime: number;
  /** Whole minutes, rounded. */
  averageMinutes: number | null;
  medianMinutes: number | null;
}

/** The middle of an ascending list, or the rounded mean of the two middle values. */
function medianOf(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / HALF);
  if (sorted.length % HALF === 1) return sorted[middle] ?? null;
  return Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / HALF);
}

/**
 * Stats of deliveries whose waits are `minutes` (any order) and of which `onTime` kept the
 * promise. Every delivery has its wait: `delivered` is the length of the list.
 */
export function deliveryStatsOf(minutes: readonly number[], onTime: number): DeliveryStats {
  const sorted = [...minutes].sort((a, b) => a - b);
  const total = sorted.reduce((sum, wait) => sum + wait, 0);
  return {
    delivered: sorted.length,
    onTime,
    averageMinutes: sorted.length === 0 ? null : Math.round(total / sorted.length),
    medianMinutes: medianOf(sorted),
  };
}

/** Share of the deliveries on time, as a whole percent; null with no delivery. */
export function onTimePercent(stats: Pick<DeliveryStats, 'delivered' | 'onTime'>): number | null {
  return stats.delivered === 0 ? null : Math.round((stats.onTime * PERCENT) / stats.delivered);
}
