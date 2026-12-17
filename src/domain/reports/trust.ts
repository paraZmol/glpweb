import type { DayOperation } from './operations';
import type { DaySales } from './sales';

// Which stored summaries the owner's app believes (PLAN §11, 2026-12-16, security review). The
// rules cannot add up orders, so a stored summary is only as good as whoever stored it. The owner
// stores the operation and the sales of a day together, in one batch, under its uid; the
// dispatcher may store only the operation. So the owner's app takes a stored operation only when
// the same account stored the sales of that day; otherwise it computes the day again from its
// orders and stores both.

/** A summary as read back, with who stored it. */
export type StoredSummary<T> = T & { computedBy: string };

/** Whether the owner's app takes this stored pair as it is. */
export function isTrustedPair(
  operation: StoredSummary<DayOperation> | undefined,
  sales: StoredSummary<DaySales> | undefined,
): boolean {
  return !!operation && !!sales && operation.computedBy === sales.computedBy;
}
