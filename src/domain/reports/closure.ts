import type { Order } from '../orders/order';
import { isAlive } from '../orders/status';
import { MAX_SUMMARY_AGE_DAYS } from './constants';
import { dayStartOf, hasDayEnded, type ReportDay } from './report-day';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// When the numbers of a day stop moving (PLAN §11, 2026-12-16): the day is over in Peru and
// every order made that day is delivered or cancelled. Only then is it stored as a summary, read
// once and never computed again; an open day is computed from its orders on every opening.

/** Whether `day` is recent enough for the rules to take its summary at `now`. */
export const isWithinSummaryWindow = (day: ReportDay, now: Date) =>
  now.getTime() < dayStartOf(day).getTime() + MAX_SUMMARY_AGE_DAYS * MS_PER_DAY;

/**
 * Whether the numbers of `day` stopped moving at `now`: the day is over, no order of it is still
 * in progress and none was left out by the cap of orders read (`truncated`). A closed day is
 * stored when it is also within the window (`isWithinSummaryWindow`).
 */
export function isDayClosed(
  day: ReportDay,
  orders: readonly Pick<Order, 'status'>[],
  truncated: boolean,
  now: Date,
): boolean {
  return hasDayEnded(day, now) && !truncated && !orders.some((order) => isAlive(order.status));
}
