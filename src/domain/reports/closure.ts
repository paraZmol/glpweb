import type { Order } from '../orders/order';
import { isAlive } from '../orders/status';
import { hasDayEnded, type ReportDay } from './report-day';

// When the numbers of a day stop moving (PLAN §11, 2026-12-16): the day is over in Peru and
// every order made that day is delivered or cancelled. Only then is it stored as a summary, read
// once and never computed again; an open day is computed from its orders on every opening.

/**
 * Whether the summary of `day` may be stored at `now`: the day is over, no order of it is still
 * in progress and none was left out by the cap of orders read (`truncated`).
 */
export function isDayClosed(
  day: ReportDay,
  orders: readonly Pick<Order, 'status'>[],
  truncated: boolean,
  now: Date,
): boolean {
  return hasDayEnded(day, now) && !truncated && !orders.some((order) => isAlive(order.status));
}
