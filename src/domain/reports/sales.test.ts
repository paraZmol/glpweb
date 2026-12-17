// PLAN 8.1, §11 2026-12-16, glp-domain §6.14: the owner's money of a day — sales by method, by
// product and sale mode, discounts, by driver — in integer cents.
import { describe, expect, it } from 'vitest';
import { line } from '../orders/test-fixtures';
import { mergeSales, summarizeSales } from './sales';
import { DAY, delivered, order } from './test-fixtures';

const PROMO_LINE = line({
  unitPriceCents: 4700,
  discountCents: 1000,
  quantity: 2,
  promotionId: 'o00',
  promotionTitle: 'Oferta de diciembre',
});

const DAY_ORDERS = [
  delivered(20),
  delivered(30, 'driver-2', {
    lines: [PROMO_LINE, line({ saleMode: 'full', unitPriceCents: 12_000, listPriceCents: 12_000 })],
    totalCents: 21_400,
    payment: { method: 'yape', amountCents: 21_400 },
  }),
  order({ status: 'cancelled', cancellation: { reason: 'duplicate' }, totalCents: 99_999 }),
  order({ status: 'onTheWay', driverUid: 'driver-1' }),
];

describe('summarizeSales', () => {
  const day = summarizeSales(DAY, 'PEN', DAY_ORDERS);

  it('counts only delivered orders as sales', () => {
    expect(day.delivered).toBe(2);
    expect(day.totalCents).toBe(26_600);
  });

  it('adds up what promotions took off', () => {
    expect(day.discountCents).toBe(1000);
  });

  it('splits by payment method, every method present', () => {
    expect(day.byMethod).toEqual({
      cash: { count: 1, cents: 5200 },
      yape: { count: 1, cents: 21_400 },
      plin: { count: 0, cents: 0 },
    });
  });

  it('splits by product and sale mode at the frozen price', () => {
    expect(day.products['p00:refill']).toMatchObject({ units: 3, cents: 5200 + 9400 });
    expect(day.products['p00:full']).toMatchObject({
      units: 1,
      cents: 12_000,
      name: 'Balón 10 kg',
    });
  });

  it('keeps each driver its sales and the cash it hands over', () => {
    expect(day.drivers).toEqual({
      'driver-1': { delivered: 1, totalCents: 5200, cashCents: 5200 },
      'driver-2': { delivered: 1, totalCents: 21_400, cashCents: 0 },
    });
  });

  it('adds the product lines up to the total of the sales', () => {
    const lines = Object.values(day.products).reduce((sum, product) => sum + product.cents, 0);
    expect(lines).toBe(day.totalCents);
  });

  it('is zero without sales', () => {
    expect(summarizeSales(DAY, 'PEN', [order()])).toMatchObject({ delivered: 0, totalCents: 0 });
  });
});

describe('mergeSales', () => {
  const first = summarizeSales('2026-12-09', 'PEN', [delivered(10, 'driver-2')]);
  const second = summarizeSales(DAY, 'PEN', DAY_ORDERS);
  const report = mergeSales('PEN', [first, second]);

  it('adds up the days in integer cents', () => {
    expect(report.days).toBe(2);
    expect(report.delivered).toBe(3);
    expect(report.totalCents).toBe(31_800);
    expect(report.byMethod.cash).toEqual({ count: 2, cents: 10_400 });
    expect(report.drivers['driver-2']).toEqual({
      delivered: 2,
      totalCents: 26_600,
      cashCents: 5200,
    });
  });

  it('lists the products by what they brought in, most first', () => {
    expect(report.products.map((product) => `${product.productId}:${product.saleMode}`)).toEqual([
      'p00:refill',
      'p00:full',
    ]);
    expect(report.products[0]).toMatchObject({ units: 4, cents: 19_800 });
  });

  it('is zero for no days', () => {
    expect(mergeSales('PEN', [])).toMatchObject({ days: 0, totalCents: 0, products: [] });
  });
});
