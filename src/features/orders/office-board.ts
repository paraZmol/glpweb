import type { Order } from '../../domain/orders/order';
import { ALIVE, type OrderStatus } from '../../domain/orders/status';

// The board of the central (PLAN 4.4, 4.5): the orders in progress, grouped by where they stand.
// Pure: the page passes the orders it read and the moment of "now".

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const ID_TAIL = 4;

export interface BoardGroup {
  status: OrderStatus;
  /** Oldest first: the one that has waited longest is on top. */
  orders: Order[];
}

/** Every status in progress, in the order the work goes, each with its orders (maybe none). */
export function groupByStatus(orders: readonly Order[]): BoardGroup[] {
  return ALIVE.map((status) => ({
    status,
    orders: orders
      .filter((order) => order.status === status)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
  }));
}

/** Whole minutes since the order was made; never negative (clocks differ a little). */
export function ageMinutes(order: Pick<Order, 'createdAt'>, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - order.createdAt.getTime()) / MS_PER_MINUTE));
}

/** "12 min", "1 h 05 min" or, for an order forgotten for a day or more, "más de 1 día". */
export function formatAge(minutes: number): string {
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours >= HOURS_PER_DAY) return 'más de 1 día';
  const rest = String(minutes % MINUTES_PER_HOUR).padStart(2, '0');
  return `${hours} h ${rest} min`;
}

/** "Lleva 12 min · prometido 25 min": the one way the board and the detail say the wait. */
export function describeWait(minutes: number, promisedMinutes: number): string {
  return `Lleva ${formatAge(minutes)} · prometido ${promisedMinutes} min`;
}

/**
 * Whether the order has waited longer than it promised and nobody has delivered it: the board
 * turns it from the tone of a pause into an alert (ui-system §5.3).
 */
export function isLate(order: Pick<Order, 'createdAt' | 'promisedMinutes'>, now: Date): boolean {
  return ageMinutes(order, now) > order.promisedMinutes;
}

/** The short number the office says out loud: the tail of the id, like `#K3F9`. */
export function shortOrderId(orderId: string): string {
  return `#${orderId.slice(-ID_TAIL).toUpperCase()}`;
}
