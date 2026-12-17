import { SALE_MODES } from '../domain/catalog/sale-mode';
import { ORDER_ORIGINS } from '../domain/orders/order';
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/orders/payment';
import { CANCEL_REASONS } from '../domain/orders/reasons';
import { ORDER_STATUSES } from '../domain/orders/status';
import { DAY_SUMMARY_VERSION } from '../domain/reports/constants';
import type { DayOperation, DriverOperation } from '../domain/reports/operations';
import { isReportDay } from '../domain/reports/report-day';
import type { DaySales, DriverSales, MethodSales, ProductSales } from '../domain/reports/sales';
import { type Parser, readOnlyConverter } from './converters';

// The day summaries of the reports (PLAN 8.1, §11 2026-12-16). A summary is a copy of what the
// orders of a closed day add up to: one that is not of this version or not of a real day reads as
// missing (null), so the day is computed again from its orders; a malformed count reads as 0.

const isWhole = (value: unknown): value is number => Number.isSafeInteger(value);
const whole = (value: unknown): number => (isWhole(value) ? value : 0);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function counts<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> {
  const stored = recordOf(value);
  return Object.fromEntries(keys.map((key) => [key, whole(stored[key])])) as Record<K, number>;
}

function mapOf<T>(value: unknown, read: (entry: Record<string, unknown>) => T): Record<string, T> {
  return Object.fromEntries(
    Object.entries(recordOf(value)).map(([key, entry]) => [key, read(recordOf(entry))]),
  );
}

const usable = (id: string, data: Record<string, unknown>) =>
  isReportDay(id) && data.day === id && data.version === DAY_SUMMARY_VERSION;

const readDriverOperation = (entry: Record<string, unknown>): DriverOperation => ({
  delivered: whole(entry.delivered),
  units: whole(entry.units),
  onTime: whole(entry.onTime),
  minutes: (Array.isArray(entry.minutes) ? entry.minutes.filter(isWhole) : []).sort(
    (a, b) => a - b,
  ),
});

/** `dailyOps/{day}`, or null when it must be computed again. */
export const parseDayOperation: Parser<DayOperation | null> = (id, _path, data) => {
  if (!usable(id, data)) return null;
  return {
    day: id,
    orders: whole(data.orders),
    byStatus: counts(data.byStatus, ORDER_STATUSES),
    byOrigin: counts(data.byOrigin, ORDER_ORIGINS),
    cancelled: counts(data.cancelled, CANCEL_REASONS),
    refillUnits: whole(data.refillUnits),
    fullUnits: whole(data.fullUnits),
    drivers: mapOf(data.drivers, readDriverOperation),
  };
};

const readMethods = (value: unknown): Record<PaymentMethod, MethodSales> => {
  const stored = recordOf(value);
  return Object.fromEntries(
    PAYMENT_METHODS.map((method) => {
      const entry = recordOf(stored[method]);
      return [method, { count: whole(entry.count), cents: whole(entry.cents) }];
    }),
  ) as Record<PaymentMethod, MethodSales>;
};

const readProduct = (entry: Record<string, unknown>): ProductSales => ({
  productId: text(entry.productId),
  saleMode: SALE_MODES.find((mode) => mode === entry.saleMode) ?? 'refill',
  brand: text(entry.brand),
  name: text(entry.name),
  weightKg: whole(entry.weightKg),
  units: whole(entry.units),
  cents: whole(entry.cents),
});

const readDriverSales = (entry: Record<string, unknown>): DriverSales => ({
  delivered: whole(entry.delivered),
  totalCents: whole(entry.totalCents),
  cashCents: whole(entry.cashCents),
});

/** `dailySales/{day}`, or null when it must be computed again. */
export const parseDaySales: Parser<DaySales | null> = (id, _path, data) => {
  if (!usable(id, data)) return null;
  return {
    day: id,
    currency: text(data.currency),
    delivered: whole(data.delivered),
    totalCents: whole(data.totalCents),
    discountCents: whole(data.discountCents),
    byMethod: readMethods(data.byMethod),
    products: mapOf(data.products, readProduct),
    drivers: mapOf(data.drivers, readDriverSales),
  };
};

export const dayOperationConverter = readOnlyConverter(parseDayOperation);
export const daySalesConverter = readOnlyConverter(parseDaySales);
