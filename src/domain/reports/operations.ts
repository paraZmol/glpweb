import type { Order } from '../orders/order';
import { ORDER_ORIGINS, type OrderOrigin } from '../orders/order';
import { CANCEL_REASONS, type CancelReason } from '../orders/reasons';
import { ORDER_STATUSES, type OrderStatus } from '../orders/status';
import {
  addWait,
  addWaits,
  type DeliveryStats,
  deliveryStatsOf,
  emptyWaits,
  type WaitTally,
} from './delivery-stats';
import type { ReportDay } from './report-day';

// The operation of a day, without a single amount of money (PLAN §11, 2026-12-16): what the
// owner and the dispatcher read. A closed day is stored as `dailyOps/{day}`.

const MS_PER_MINUTE = 60_000;

/** What the operation reads of an order. */
export type OperationOrder = Pick<
  Order,
  | 'status'
  | 'origin'
  | 'lines'
  | 'driverUid'
  | 'createdAt'
  | 'deliveredAt'
  | 'promisedMinutes'
  | 'cancellation'
>;

/** One driver's deliveries of a day; the waits as fixed-size aggregates (`WaitTally`). */
export interface DriverOperation extends WaitTally {
  delivered: number;
  /** Cylinders delivered, refill and full. */
  units: number;
  onTime: number;
}

const noDriver = (): DriverOperation => ({ delivered: 0, units: 0, onTime: 0, ...emptyWaits() });

/** `dailyOps/{day}`: the orders made that day in Peru, whatever happened to them later. */
export interface DayOperation {
  day: ReportDay;
  orders: number;
  byStatus: Record<OrderStatus, number>;
  byOrigin: Record<OrderOrigin, number>;
  cancelled: Record<CancelReason, number>;
  /** Cylinders of the delivered orders, by how they were sold. */
  refillUnits: number;
  fullUnits: number;
  /** By driver uid; only drivers who delivered. */
  drivers: Record<string, DriverOperation>;
}

const zeroes = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;

const minutesOf = (order: OperationOrder, deliveredAt: Date) =>
  Math.round((deliveredAt.getTime() - order.createdAt.getTime()) / MS_PER_MINUTE);

const keptPromise = (order: OperationOrder, deliveredAt: Date) =>
  deliveredAt.getTime() - order.createdAt.getTime() <= order.promisedMinutes * MS_PER_MINUTE;

function addDelivery(day: DayOperation, order: OperationOrder): void {
  for (const line of order.lines) {
    if (line.saleMode === 'full') day.fullUnits += line.quantity;
    else day.refillUnits += line.quantity;
  }
  const { driverUid, deliveredAt } = order;
  if (driverUid === null || deliveredAt === null) return;
  const driver = (day.drivers[driverUid] ??= noDriver());
  driver.delivered += 1;
  driver.units += order.lines.reduce((sum, line) => sum + line.quantity, 0);
  addWait(driver, minutesOf(order, deliveredAt));
  if (keptPromise(order, deliveredAt)) driver.onTime += 1;
}

/** The operation of `day` from the orders made that day. */
export function summarizeOperation(
  day: ReportDay,
  orders: readonly OperationOrder[],
): DayOperation {
  const summary: DayOperation = {
    day,
    orders: orders.length,
    byStatus: zeroes(ORDER_STATUSES),
    byOrigin: zeroes(ORDER_ORIGINS),
    cancelled: zeroes(CANCEL_REASONS),
    refillUnits: 0,
    fullUnits: 0,
    drivers: {},
  };
  for (const order of orders) {
    summary.byStatus[order.status] += 1;
    summary.byOrigin[order.origin] += 1;
    if (order.status === 'cancelled' && order.cancellation) {
      summary.cancelled[order.cancellation.reason] += 1;
    }
    if (order.status === 'delivered') addDelivery(summary, order);
  }
  return summary;
}

/** One driver over the range. */
export interface DriverOperationStats extends DeliveryStats {
  units: number;
}

/** The operation of several days (PLAN 8.1): what the screen shows. */
export interface OperationReport {
  days: number;
  orders: number;
  byStatus: Record<OrderStatus, number>;
  byOrigin: Record<OrderOrigin, number>;
  cancelled: Record<CancelReason, number>;
  refillUnits: number;
  fullUnits: number;
  delivery: DeliveryStats;
  drivers: Record<string, DriverOperationStats>;
}

function addCounts<K extends string>(into: Record<K, number>, from: Record<K, number>): void {
  for (const key of Object.keys(into) as K[]) into[key] += from[key] ?? 0;
}

function mergeDrivers(days: readonly DayOperation[]): Record<string, DriverOperation> {
  const merged: Record<string, DriverOperation> = {};
  for (const day of days) {
    for (const [uid, driver] of Object.entries(day.drivers)) {
      const into = (merged[uid] ??= noDriver());
      into.delivered += driver.delivered;
      into.units += driver.units;
      into.onTime += driver.onTime;
      addWaits(into, driver);
    }
  }
  return merged;
}

/** The counts of the days added up, as one day without a date. */
function countsOf(days: readonly DayOperation[]): DayOperation {
  const total = summarizeOperation('', []);
  for (const day of days) {
    total.orders += day.orders;
    addCounts(total.byStatus, day.byStatus);
    addCounts(total.byOrigin, day.byOrigin);
    addCounts(total.cancelled, day.cancelled);
    total.refillUnits += day.refillUnits;
    total.fullUnits += day.fullUnits;
  }
  return total;
}

const statsOf = (driver: DriverOperation): DriverOperationStats => ({
  ...deliveryStatsOf(driver, driver.onTime),
  units: driver.units,
});

function allWaits(drivers: readonly DriverOperation[]): WaitTally {
  const waits = emptyWaits();
  for (const driver of drivers) addWaits(waits, driver);
  return waits;
}

/** The days added up; delivery times come from the summed histograms. */
export function mergeOperation(days: readonly DayOperation[]): OperationReport {
  const { orders, byStatus, byOrigin, cancelled, refillUnits, fullUnits } = countsOf(days);
  const drivers = mergeDrivers(days);
  const all = Object.values(drivers);
  return {
    days: days.length,
    orders,
    byStatus,
    byOrigin,
    cancelled,
    refillUnits,
    fullUnits,
    delivery: deliveryStatsOf(
      allWaits(all),
      all.reduce((sum, driver) => sum + driver.onTime, 0),
    ),
    drivers: Object.fromEntries(
      Object.entries(drivers).map(([uid, driver]) => [uid, statsOf(driver)]),
    ),
  };
}
