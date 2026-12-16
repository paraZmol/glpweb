import { describe, expect, it } from 'vitest';
import type { Product } from '../../domain/catalog/product';
import type { Promotion } from '../../domain/pricing/promotion';
import {
  cartFromParam,
  cartToParam,
  cartTotalCents,
  offerLeftOutCause,
  quantityOf,
  withQuantity,
} from './order-cart';

const product = (id: string, refill: number, full: number | null, active = true): Product => ({
  id,
  brand: 'Marca Uno',
  brandColor: null,
  weightKg: 10,
  name: 'Balón 10 kg',
  refillPriceCents: refill,
  fullPriceCents: full,
  currency: 'PEN',
  active,
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const PRODUCTS = [
  product('p00', 4800, 17500),
  product('p01', 3800, null),
  product('p02', 7000, null, false),
];

describe('cart in the address', () => {
  it('goes out and comes back the same', () => {
    const cart = [
      { productId: 'p00', saleMode: 'refill', quantity: 2 },
      { productId: 'p00', saleMode: 'full', quantity: 1 },
    ] as const;
    expect(cartToParam(cart)).toBe('p00-refill-2.p00-full-1');
    expect(cartFromParam(cartToParam(cart), PRODUCTS)).toEqual(cart);
  });

  it('drops what is not sellable, malformed or repeated', () => {
    const text = [
      'p00-refill-1',
      'p00-refill-5',
      'p01-full-1',
      'p02-refill-1',
      'zz-refill-1',
      'p00-x-1',
      'p00-full-0',
      'p00-full-1-2',
    ].join('.');
    expect(cartFromParam(text, PRODUCTS)).toEqual([
      { productId: 'p00', saleMode: 'refill', quantity: 1 },
    ]);
    expect(cartFromParam(null, PRODUCTS)).toEqual([]);
    expect(cartFromParam('', PRODUCTS)).toEqual([]);
  });

  it('never keeps more than six lines', () => {
    const many = Array.from({ length: 8 }, (_, i) => product(`p0${i}`, 1000, 2000));
    const text = many.map((p) => `${p.id}-refill-1`).join('.');
    expect(cartFromParam(text, many)).toHaveLength(6);
  });
});

describe('withQuantity', () => {
  const base = [{ productId: 'p00', saleMode: 'refill', quantity: 2 }] as const;
  const refill = (productId: string) => ({ productId, saleMode: 'refill' }) as const;

  it('changes, adds and removes a line without moving the others', () => {
    const added = withQuantity(base, refill('p01'), 1, 5);
    expect(added.map((line) => line.productId)).toEqual(['p00', 'p01']);
    const changed = withQuantity(added, refill('p00'), 3, 5);
    expect(changed.map((line) => line.quantity)).toEqual([3, 1]);
    expect(withQuantity(changed, refill('p00'), 0, 5)).toEqual([
      { productId: 'p01', saleMode: 'refill', quantity: 1 },
    ]);
  });

  it('refuses to go over the cylinders of an order, but lets the number go down', () => {
    expect(withQuantity(base, refill('p00'), 4, 3)).toEqual(base);
    expect(withQuantity(base, refill('p00'), 1, 1)[0]?.quantity).toBe(1);
  });

  it('reads the quantity of one product sold one way', () => {
    expect(quantityOf(base, 'p00', 'refill')).toBe(2);
    expect(quantityOf(base, 'p00', 'full')).toBe(0);
  });
});

describe('cartTotalCents', () => {
  it('adds the list prices of each way of buying', () => {
    const cart = [
      { productId: 'p00', saleMode: 'refill', quantity: 2 },
      { productId: 'p00', saleMode: 'full', quantity: 1 },
    ] as const;
    expect(cartTotalCents(cart, PRODUCTS, 5)).toBe(2 * 4800 + 17500);
  });

  it('is null when empty, over the limit or something left the sale', () => {
    const line = (productId: string, quantity: number) =>
      [{ productId, saleMode: 'refill', quantity }] as const;
    expect(cartTotalCents([], PRODUCTS, 5)).toBeNull();
    expect(cartTotalCents(line('p00', 6), PRODUCTS, 5)).toBeNull();
    expect(cartTotalCents(line('p02', 1), PRODUCTS, 5)).toBeNull();
  });
});

// Legal and UX review, 2026-12-14: the card of a product says when its offer would not apply.
describe('offerLeftOutCause', () => {
  const NOW = new Date('2026-12-14T15:00:00Z');
  const products = [0, 1, 2, 3].map((i) => ({
    ...product(`p0${i}`, 5000, null),
    promotedUntil: new Date(NOW.getTime() + 60_000),
  }));
  // Each saves more than the one before it.
  const promotions = products.map(({ id }, i): Promotion => ({
    id: `o0${i}`,
    title: `Oferta ${i}`,
    deal: { type: 'amountOff', amountCents: 100 * (i + 1) },
    productIds: [id],
    saleMode: 'refill',
    startsAt: new Date(NOW.getTime() - 60_000),
    endsAt: new Date(NOW.getTime() + 60_000),
    active: true,
    maxUnitsPerOrder: 1,
    totalUnits: null,
    soldUnits: 0,
    conditions: '',
    createdBy: 'owner',
    createdAt: NOW,
    updatedAt: NOW,
    switchedOffBy: null,
    switchedOffAt: null,
  }));
  const refill = (id: string) => ({ productId: id, saleMode: 'refill', quantity: 1 }) as const;
  const leftOut = (ids: readonly string[], asked: string) =>
    offerLeftOutCause(ids.map(refill), refill(asked), products, 10, promotions, NOW);

  it('is true for the weakest of four, in the cart or about to be added', () => {
    expect(leftOut(['p00', 'p01', 'p02', 'p03'], 'p00')).toBe('offerCap');
    expect(leftOut(['p01', 'p02', 'p03'], 'p00')).toBe('offerCap');
  });

  it('is false for an offer that would take the place of another, and under the cap', () => {
    expect(leftOut(['p00', 'p01', 'p02'], 'p03')).toBeNull();
    expect(leftOut(['p01', 'p02'], 'p00')).toBeNull();
  });
});
