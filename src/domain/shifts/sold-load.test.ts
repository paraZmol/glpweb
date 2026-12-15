// PLAN 5.4 (user 2026-12-15): the delivery counter of a shift, added to in the request that
// marks an order delivered; never more than the approved load.
import { describe, expect, it } from 'vitest';
import { deliveredByProduct, deliveryOverload, soldLoadAfter } from './sold-load';

const lines = (...pairs: [string, number][]) =>
  pairs.map(([productId, quantity]) => ({ productId, quantity }));

describe('soldLoadAfter', () => {
  it('starts the counter with the first delivery', () => {
    expect(soldLoadAfter({}, lines(['p00', 2]))).toEqual({ p00: 2 });
  });

  it('adds every line of a product, refill and full alike, and keeps the others', () => {
    expect(soldLoadAfter({ p00: 1, p03: 4 }, lines(['p00', 2], ['p01', 1], ['p00', 1]))).toEqual({
      p00: 4,
      p01: 1,
      p03: 4,
    });
  });

  it('does not change the counter it was given', () => {
    const sold = { p00: 1 };
    soldLoadAfter(sold, lines(['p00', 2]));
    expect(sold).toEqual({ p00: 1 });
  });
});

describe('deliveryOverload', () => {
  const APPROVED = { p00: 6, p01: 2 };

  it('is empty while the approved load covers the order', () => {
    expect(deliveryOverload(APPROVED, { p00: 4 }, lines(['p00', 2], ['p01', 2]))).toEqual([]);
  });

  it('names a product the order takes past the approved load', () => {
    expect(deliveryOverload(APPROVED, { p00: 5 }, lines(['p00', 2], ['p01', 1]))).toEqual(['p00']);
  });

  it('counts two lines of one product together', () => {
    expect(deliveryOverload(APPROVED, {}, lines(['p01', 1], ['p01', 2]))).toEqual(['p01']);
  });

  it('names a product the shift never took out', () => {
    expect(deliveryOverload(APPROVED, {}, lines(['p03', 1]))).toEqual(['p03']);
  });
});

describe('deliveredByProduct', () => {
  it('trusts the counter when the shift has one', () => {
    expect(deliveredByProduct({ p00: 3 }, lines(['p00', 9]))).toEqual({ p00: 3 });
    expect(deliveredByProduct({}, lines(['p00', 9]))).toEqual({});
  });

  it('counts the delivered lines of a shift older than the counter', () => {
    expect(deliveredByProduct(null, lines(['p00', 2], ['p00', 1], ['p01', 1]))).toEqual({
      p00: 3,
      p01: 1,
    });
  });
});
