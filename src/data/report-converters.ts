import { SALE_MODES } from '../domain/catalog/sale-mode';
import { ORDER_ORIGINS } from '../domain/orders/order';
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/orders/payment';
import { CANCEL_REASONS } from '../domain/orders/reasons';
import { ORDER_STATUSES } from '../domain/orders/status';
import {
  DAY_SUMMARY_VERSION,
  MAX_SUMMARY_DRIVERS,
  MAX_SUMMARY_PRODUCTS,
} from '../domain/reports/constants';
import { decodeDrivers } from '../domain/reports/driver-codec';
import type { DayOperation } from '../domain/reports/operations';
import { isReportDay } from '../domain/reports/report-day';
import type { DaySales, DriverSales, MethodSales, ProductSales } from '../domain/reports/sales';
import type { StoredSummary } from '../domain/reports/trust';
import { type Parser, readOnlyConverter } from './converters';

// The day summaries of the reports (PLAN 8.1, §11 2026-12-16). A summary is a copy of what the
// orders of a closed day add up to: one that is not of this version, not of a real day or without
// who stored it reads as missing (null), so the day is computed again from its orders; a
// malformed count reads as 0. Who stored it (`computedBy`) comes back with it: the owner's app
// believes an operation only when the same account stored the sales (`isTrustedPair`).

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

/**
 * The entries of a stored map, at most `cap`: the rules cap how many keys the map of the sales
 * holds, not what each value holds (the owner stores them; PLAN §11, 2026-12-16).
 */
function mapOf<T>(
  value: unknown,
  cap: number,
  read: (entry: Record<string, unknown>) => T,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(recordOf(value))
      .slice(0, cap)
      .map(([key, entry]) => [key, read(recordOf(entry))]),
  );
}

/** Brand and name of a product as the catalogue caps them. */
const MAX_PRODUCT_TEXT = 60;

const usable = (id: string, data: Record<string, unknown>) =>
  isReportDay(id) &&
  data.day === id &&
  data.version === DAY_SUMMARY_VERSION &&
  typeof data.computedBy === 'string' &&
  data.computedBy !== '';

/** `dailyOps/{day}`, or null when it must be computed again. */
export const parseDayOperation: Parser<StoredSummary<DayOperation> | null> = (id, _path, data) => {
  if (!usable(id, data)) return null;
  return {
    computedBy: text(data.computedBy),
    day: id,
    orders: whole(data.orders),
    byStatus: counts(data.byStatus, ORDER_STATUSES),
    byOrigin: counts(data.byOrigin, ORDER_ORIGINS),
    cancelled: counts(data.cancelled, CANCEL_REASONS),
    refillUnits: whole(data.refillUnits),
    fullUnits: whole(data.fullUnits),
    drivers: decodeDrivers(data.drivers),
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
  brand: text(entry.brand).slice(0, MAX_PRODUCT_TEXT),
  name: text(entry.name).slice(0, MAX_PRODUCT_TEXT),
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
export const parseDaySales: Parser<StoredSummary<DaySales> | null> = (id, _path, data) => {
  if (!usable(id, data)) return null;
  return {
    computedBy: text(data.computedBy),
    day: id,
    currency: text(data.currency),
    delivered: whole(data.delivered),
    totalCents: whole(data.totalCents),
    discountCents: whole(data.discountCents),
    byMethod: readMethods(data.byMethod),
    products: mapOf(data.products, MAX_SUMMARY_PRODUCTS, readProduct),
    drivers: mapOf(data.drivers, MAX_SUMMARY_DRIVERS, readDriverSales),
  };
};

export const dayOperationConverter = readOnlyConverter(parseDayOperation);
export const daySalesConverter = readOnlyConverter(parseDaySales);
