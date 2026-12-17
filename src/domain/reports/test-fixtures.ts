// Shared data of the report tests: invented ids and names (the repo is public).
import type { Order } from '../orders/order';
import { line } from '../orders/test-fixtures';

/** 2026-12-10 at 10:00 a. m. in Peru. */
export const MORNING = new Date('2026-12-10T15:00:00Z');
export const DAY = '2026-12-10';
const MS_PER_MINUTE = 60_000;

export const minutesAfter = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * MS_PER_MINUTE);

/** A pending app order of one refill made in the morning of `DAY`. */
export function order(change: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    status: 'pending',
    origin: 'app',
    customerUid: 'customer-1',
    zone: { lat: -12.05, lng: -77.04 },
    lines: [line()],
    currency: 'PEN',
    totalCents: 5200,
    outsideCoverage: false,
    promisedMinutes: 30,
    driverUid: null,
    shiftId: null,
    createdBy: 'customer-1',
    createdAt: MORNING,
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    ...change,
  };
}

/** Delivered by `driverUid` `minutes` after it was made, paid in cash with the exact amount. */
export function delivered(
  minutes: number,
  driverUid = 'driver-1',
  change: Partial<Order> = {},
): Order {
  return order({
    status: 'delivered',
    driverUid,
    shiftId: 'shift-1',
    deliveredAt: minutesAfter(MORNING, minutes),
    payment: { method: 'cash', amountCents: 5200, paidWithCents: 5200, changeCents: 0 },
    ...change,
  });
}
