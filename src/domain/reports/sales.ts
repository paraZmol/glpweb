import type { SaleMode } from '../catalog/sale-mode';
import { lineKey } from '../orders/lines';
import type { Order } from '../orders/order';
import { PAYMENT_METHODS, type PaymentMethod } from '../orders/payment';
import type { ReportDay } from './report-day';

// The money of a day (PLAN §11, 2026-12-16; glp-domain §6.14): the owner's only. A sale is a
// delivered order, counted on the day it was made. Integer cents from end to end. A closed day is
// stored as `dailySales/{day}`.

/** What the sales read of an order. */
export type SalesOrder = Pick<Order, 'status' | 'lines' | 'totalCents' | 'driverUid' | 'payment'>;

export interface MethodSales {
  count: number;
  cents: number;
}

/** A product sold one way; brand, name and weight as frozen in the latest line read. */
export interface ProductSales {
  productId: string;
  saleMode: SaleMode;
  brand: string;
  name: string;
  weightKg: number;
  units: number;
  cents: number;
}

export interface DriverSales {
  delivered: number;
  totalCents: number;
  /** The cash part: what the driver hands over at the settlement. */
  cashCents: number;
}

/** `dailySales/{day}`. */
export interface DaySales {
  day: ReportDay;
  currency: string;
  delivered: number;
  totalCents: number;
  /** What promotions took off the list price. */
  discountCents: number;
  byMethod: Record<PaymentMethod, MethodSales>;
  /** By `lineKey` (`p00:refill`). */
  products: Record<string, ProductSales>;
  /** By driver uid. */
  drivers: Record<string, DriverSales>;
}

const noMethods = (): Record<PaymentMethod, MethodSales> =>
  Object.fromEntries(PAYMENT_METHODS.map((method) => [method, { count: 0, cents: 0 }])) as Record<
    PaymentMethod,
    MethodSales
  >;

function addLines(day: DaySales, order: SalesOrder): void {
  for (const line of order.lines) {
    const { productId, saleMode, brand, name, weightKg } = line;
    const product = (day.products[lineKey(line)] ??= {
      productId,
      saleMode,
      brand,
      name,
      weightKg,
      units: 0,
      cents: 0,
    });
    Object.assign(product, { brand, name, weightKg });
    product.units += line.quantity;
    product.cents += line.unitPriceCents * line.quantity;
    day.discountCents += line.discountCents;
  }
}

function addSale(day: DaySales, order: SalesOrder): void {
  day.delivered += 1;
  day.totalCents += order.totalCents;
  addLines(day, order);
  const method = order.payment?.method;
  const cash = method === 'cash' ? order.totalCents : 0;
  if (method) {
    day.byMethod[method].count += 1;
    day.byMethod[method].cents += order.totalCents;
  }
  if (order.driverUid === null) return;
  const driver = (day.drivers[order.driverUid] ??= { delivered: 0, totalCents: 0, cashCents: 0 });
  driver.delivered += 1;
  driver.totalCents += order.totalCents;
  driver.cashCents += cash;
}

/** The sales of `day` from the orders made that day: only the delivered ones count. */
export function summarizeSales(
  day: ReportDay,
  currency: string,
  orders: readonly SalesOrder[],
): DaySales {
  const summary: DaySales = {
    day,
    currency,
    delivered: 0,
    totalCents: 0,
    discountCents: 0,
    byMethod: noMethods(),
    products: {},
    drivers: {},
  };
  for (const order of orders) if (order.status === 'delivered') addSale(summary, order);
  return summary;
}

/** The sales of several days (PLAN 8.1): products by what they brought in, most first. */
export interface SalesReport extends Omit<DaySales, 'day' | 'products'> {
  days: number;
  products: ProductSales[];
}

function mergeInto(total: DaySales, day: DaySales): void {
  total.delivered += day.delivered;
  total.totalCents += day.totalCents;
  total.discountCents += day.discountCents;
  for (const method of PAYMENT_METHODS) {
    total.byMethod[method].count += day.byMethod[method]?.count ?? 0;
    total.byMethod[method].cents += day.byMethod[method]?.cents ?? 0;
  }
  for (const [key, product] of Object.entries(day.products)) {
    const into = (total.products[key] ??= { ...product, units: 0, cents: 0 });
    into.units += product.units;
    into.cents += product.cents;
  }
  for (const [uid, driver] of Object.entries(day.drivers)) {
    const into = (total.drivers[uid] ??= { delivered: 0, totalCents: 0, cashCents: 0 });
    into.delivered += driver.delivered;
    into.totalCents += driver.totalCents;
    into.cashCents += driver.cashCents;
  }
}

const byIncome = (a: ProductSales, b: ProductSales) =>
  b.cents - a.cents || lineKey(a).localeCompare(lineKey(b));

/** The days added up, in `currency` (the distributor's: every day is in it). */
export function mergeSales(currency: string, days: readonly DaySales[]): SalesReport {
  const total = summarizeSales('', currency, []);
  for (const day of days) mergeInto(total, day);
  const { delivered, totalCents, discountCents, byMethod, drivers } = total;
  return {
    days: days.length,
    currency,
    delivered,
    totalCents,
    discountCents,
    byMethod,
    drivers,
    products: Object.values(total.products).sort(byIncome),
  };
}
