// PLAN 4.2 (user 2026-12-13): the promotions of 3.5 applied to the order, frozen in its lines.
import { describe, expect, it } from 'vitest';
import { CATALOG, NOW, product, promotion } from '../../../tests/support/pricing-fixtures';
import { MAX_ORDER_LINES, MAX_PROMOTIONS_PER_ORDER } from './constants';
import type { LineRequest } from './lines';
import { checkPricedLines, freezeLines } from './pricer';
import {
  leavesOutPromotions,
  linesLeftOut,
  promotionPricer,
  unitsByPromotion,
  unitsToGiveBack,
} from './promotion-pricer';
import { orderTotals } from './totals';

const refill = (productId: string, quantity: number): LineRequest => ({
  productId,
  saleMode: 'refill',
  quantity,
});

const SIX = ['p00', 'p01', 'p02', 'p03', 'p04', 'p05'];
/** Six 10 kg products, each S/ 1.00 dearer than the one before, locked for a week. */
const SIX_PRODUCTS = SIX.map((id, index) =>
  product({ id, refillPriceCents: 5200 + index * 100, sortOrder: index }),
);

describe('promotionPricer', () => {
  it('freezes the price of the promotion in the line, with the list price as the "before"', () => {
    const lines = freezeLines({
      lines: [refill('p00', 2)],
      products: CATALOG,
      at: NOW,
      pricer: promotionPricer([promotion()]),
    });
    expect(lines).toEqual([
      expect.objectContaining({
        quantity: 2,
        listPriceCents: 5200,
        unitPriceCents: 4800,
        discountCents: 800,
        promotionId: 'o00',
      }),
    ]);
    expect(orderTotals(lines)).toMatchObject({ totalCents: 9600, discountCents: 800 });
  });

  // PLAN 4.2 (user 2026-12-13): customer, driver and office read which offer it was.
  it('freezes the title of the promotion in each line that takes it, and none at list price', () => {
    const priced = promotionPricer([promotion({ title: 'Semana del gas' })])({
      lines: [refill('p00', 3)],
      products: CATALOG,
      at: NOW,
    });
    expect(priced).toEqual([
      expect.objectContaining({ promotionId: 'o00', promotionTitle: 'Semana del gas' }),
      expect.objectContaining({ promotionId: null, promotionTitle: null }),
    ]);
  });

  it('gives back what the order checks: the units asked for, at the catalogue list price', () => {
    const asked = [refill('p00', 3)];
    const priced = promotionPricer([promotion()])({ lines: asked, products: CATALOG, at: NOW });
    expect(() => checkPricedLines(asked, priced, CATALOG)).not.toThrow();
    expect(priced).toHaveLength(2);
  });

  it('charges the list price when no promotion is live (invariant 11)', () => {
    const ended = promotion({ endsAt: new Date(NOW.getTime() - 1) });
    const priced = promotionPricer([ended])({
      lines: [refill('p00', 1)],
      products: CATALOG,
      at: NOW,
    });
    expect(priced).toEqual([expect.objectContaining({ unitPriceCents: 5200, promotionId: null })]);
  });

  it('puts the free unit of "lleva 2, paga 1" in a line of its own at 0', () => {
    const twoForOne = promotion({
      deal: { type: 'buyXPayY', buyUnits: 2, payUnits: 1 },
      totalUnits: 50,
    });
    const priced = promotionPricer([twoForOne])({
      lines: [refill('p00', 2)],
      products: CATALOG,
      at: NOW,
    });
    expect(priced.map((line) => [line.quantity, line.unitPriceCents, line.promotionId])).toEqual([
      [1, 5200, 'o00'],
      [1, 0, 'o00'],
    ]);
  });

  it(`never takes more than ${MAX_PROMOTIONS_PER_ORDER} promotions: it drops the ones that save the least`, () => {
    const promotions = SIX.map((id, index) =>
      promotion({
        id: `o0${index}`,
        productIds: [id],
        deal: { type: 'amountOff', amountCents: 100 + index * 100 },
      }),
    );
    const priced = promotionPricer(promotions)({
      lines: SIX.map((id) => refill(id, 1)),
      products: SIX_PRODUCTS,
      at: NOW,
    });
    expect([...unitsByPromotion(priced).keys()].sort()).toEqual(['o03', 'o04', 'o05']);
    expect(priced).toHaveLength(SIX.length);
  });

  it(`never passes ${MAX_ORDER_LINES} lines when a promotion would split one`, () => {
    const capped = promotion({ maxUnitsPerOrder: 1 });
    const priced = promotionPricer([capped])({
      lines: [refill('p00', 2), ...SIX.slice(1).map((id) => refill(id, 1))],
      products: SIX_PRODUCTS,
      at: NOW,
    });
    expect(priced).toHaveLength(MAX_ORDER_LINES);
    expect(priced.every((line) => line.promotionId === null)).toBe(true);
  });

  it('keeps a split that still fits', () => {
    const capped = promotion({ maxUnitsPerOrder: 1 });
    const priced = promotionPricer([capped])({
      lines: [refill('p00', 2), refill('p01', 1)],
      products: CATALOG,
      at: NOW,
    });
    expect(priced.map((line) => [line.productId, line.quantity, line.promotionId])).toEqual([
      ['p00', 1, 'o00'],
      ['p00', 1, null],
      ['p01', 1, null],
    ]);
  });
});

describe('unitsByPromotion', () => {
  it('adds the units of every line of each promotion, the free ones included', () => {
    const units = unitsByPromotion([
      { promotionId: 'o00', quantity: 2 },
      { promotionId: null, quantity: 5 },
      { promotionId: 'o00', quantity: 1 },
      { promotionId: 'o01', quantity: 1 },
    ]);
    expect([...units]).toEqual([
      ['o00', 3],
      ['o01', 1],
    ]);
  });

  it('is empty for an order at list price', () => {
    expect(unitsByPromotion([{ promotionId: null, quantity: 2 }]).size).toBe(0);
  });
});

// PLAN 4.2 (user 2026-12-13): cancelling gives the units back to each promotion the order took.
describe('unitsToGiveBack', () => {
  const lines = [
    { promotionId: 'o00', quantity: 1 },
    { promotionId: 'o00', quantity: 1 },
    { promotionId: null, quantity: 3 },
    { promotionId: 'o01', quantity: 2 },
  ];
  const order = { lines, createdAt: NOW };

  it('gives each promotion of the lines the units they took, free ones included', () => {
    const back = unitsToGiveBack(order, [promotion(), promotion({ id: 'o01' })]);
    expect(back.map(({ promotion: p, units }) => [p.id, units])).toEqual([
      ['o00', 2],
      ['o01', 2],
    ]);
  });

  it('gives nothing to a promotion created after the order: its slot was reused', () => {
    const reused = promotion({ id: 'o01', createdAt: new Date(NOW.getTime() + 1) });
    expect(unitsToGiveBack(order, [promotion(), reused]).map(({ promotion: p }) => p.id)).toEqual([
      'o00',
    ]);
  });

  it('gives nothing to a promotion the lines do not name, nor to one it cannot read', () => {
    expect(unitsToGiveBack(order, [promotion({ id: 'o05' })])).toEqual([]);
    expect(
      unitsToGiveBack({ lines: [{ promotionId: null, quantity: 1 }], createdAt: NOW }, [
        promotion(),
      ]),
    ).toEqual([]);
  });
});

// User 2026-12-13 (legal review): the summary says when the cap leaves an offer out.
describe('leavesOutPromotions', () => {
  const promotions = SIX.map((id, index) =>
    promotion({
      id: `o0${index}`,
      productIds: [id],
      deal: { type: 'amountOff', amountCents: 100 + index * 100 },
    }),
  );
  const input = (ids: readonly string[]) => ({
    lines: ids.map((id) => refill(id, 1)),
    products: SIX_PRODUCTS,
    at: NOW,
  });

  it(`is true when more than ${MAX_PROMOTIONS_PER_ORDER} different promotions would apply`, () => {
    expect(leavesOutPromotions(input(SIX.slice(0, MAX_PROMOTIONS_PER_ORDER + 1)), promotions)).toBe(
      true,
    );
  });

  it(`is false with ${MAX_PROMOTIONS_PER_ORDER} or fewer, and without promotions`, () => {
    expect(leavesOutPromotions(input(SIX.slice(0, MAX_PROMOTIONS_PER_ORDER)), promotions)).toBe(
      false,
    );
    expect(leavesOutPromotions(input(SIX), [])).toBe(false);
  });

  it('names the lines that stay at list price: the ones that save the least', () => {
    const over = SIX.slice(0, MAX_PROMOTIONS_PER_ORDER + 1);
    expect([...linesLeftOut(input(over), promotions)]).toEqual([[`${SIX[0]}:refill`, 'offerCap']]);
    expect(linesLeftOut(input(SIX.slice(0, MAX_PROMOTIONS_PER_ORDER)), promotions).size).toBe(0);
  });

  // Lines split by "lleva 2, paga 1" can pass the lines of one order with only three offers: the
  // one that saves the least goes, and its card must say so like the summary does.
  it('names the line left at list price when the split lines would pass the limit of lines', () => {
    const buyTwo = SIX.slice(0, 3).map((id, index) =>
      promotion({
        id: `o0${index}`,
        productIds: [id],
        deal: { type: 'buyXPayY', buyUnits: 2, payUnits: 1 },
      }),
    );
    const lines = SIX.slice(0, 3).map((id) => refill(id, 3));
    const left = linesLeftOut({ lines, products: SIX_PRODUCTS, at: NOW }, buyTwo);
    const priced = promotionPricer(buyTwo)({ lines, products: SIX_PRODUCTS, at: NOW });
    const atList = SIX.slice(0, 3).filter(
      (id) => !priced.some((l) => l.productId === id && l.promotionId),
    );
    expect(atList.length).toBeGreaterThan(0);
    expect([...left.keys()].sort()).toEqual(atList.map((id) => `${id}:refill`).sort());
    expect([...left.values()]).toEqual(atList.map(() => 'lineCap'));
  });
});
