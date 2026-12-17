// PLAN 5.5: the driver's "cuadre" of a shift (glp-domain §4): went out with, delivered, still
// has, empties to bring back, collected by method, cash to hand over.
import { describe, expect, it } from 'vitest';
import { isTallyComplete, shiftTally, type TalliedOrder } from './tally';

const SHIFT = { approvedLoad: { p00: 6, p01: 2 }, soldLoad: { p00: 3, p01: 1 } };

const order = (
  lines: [string, number, 'refill' | 'full'][],
  payment: TalliedOrder['payment'],
): TalliedOrder => ({
  lines: lines.map(([productId, quantity, saleMode]) => ({ productId, quantity, saleMode })),
  payment,
});

const DELIVERED: TalliedOrder[] = [
  order(
    [
      ['p00', 2, 'refill'],
      ['p01', 1, 'full'],
    ],
    { method: 'cash', amountCents: 28900, paidWithCents: 30000, changeCents: 1100 },
  ),
  order([['p00', 1, 'refill']], { method: 'yape', amountCents: 5200 }),
];

describe('shiftTally', () => {
  it('gives every figure of the cuadre', () => {
    expect(shiftTally(SHIFT, DELIVERED)).toEqual({
      leftWith: { p00: 6, p01: 2 },
      delivered: { p00: 3, p01: 1 },
      stillHas: { p00: 3, p01: 1 },
      // A full cylinder sold brings no empty back (glp-domain §6.13).
      emptiesExpected: { p00: 3 },
      collectedCents: { cash: 28900, yape: 5200, plin: 0 },
      cashToHandOverCents: 28900,
      deliveredOrders: 2,
    });
  });

  it('hands over only the cash: Yape and Plin are already in the account', () => {
    const tally = shiftTally(SHIFT, [
      order([['p00', 1, 'refill']], { method: 'plin', amountCents: 5200 }),
    ]);
    expect(tally.cashToHandOverCents).toBe(0);
    expect(tally.collectedCents.plin).toBe(5200);
  });

  it('is the whole load when nothing was delivered', () => {
    expect(shiftTally({ approvedLoad: { p00: 6 }, soldLoad: {} }, [])).toMatchObject({
      delivered: {},
      stillHas: { p00: 6 },
      emptiesExpected: {},
      cashToHandOverCents: 0,
      deliveredOrders: 0,
    });
  });

  it('counts the delivered lines of a shift older than its counter', () => {
    expect(shiftTally({ ...SHIFT, soldLoad: null }, DELIVERED).stillHas).toEqual({
      p00: 3,
      p01: 1,
    });
  });
});

describe('isTallyComplete', () => {
  it('is complete when the orders read add up to the counter', () => {
    expect(isTallyComplete(SHIFT.soldLoad, DELIVERED)).toBe(true);
    expect(isTallyComplete({}, [])).toBe(true);
  });

  it('misses a page when they do not', () => {
    expect(isTallyComplete(SHIFT.soldLoad, DELIVERED.slice(1))).toBe(false);
    expect(isTallyComplete({}, DELIVERED)).toBe(false);
  });

  it('has nothing to compare with in a shift older than its counter', () => {
    expect(isTallyComplete(null, [])).toBe(true);
  });
});
