import { describe, expect, it } from 'vitest';
import type { Product } from '../../domain/catalog/product';
import type { OrderLine } from '../../domain/orders/lines';
import { planRepeat } from './repeat-cart';

const product = (id: string, full: number | null, active = true): Product => ({
  id,
  brand: 'Marca Uno',
  brandColor: null,
  weightKg: 10,
  name: 'Balón 10 kg',
  refillPriceCents: 5000,
  fullPriceCents: full,
  currency: 'PEN',
  active,
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const line = (productId: string, saleMode: 'refill' | 'full', quantity: number): OrderLine => ({
  productId,
  saleMode,
  quantity,
  brand: 'Marca Uno',
  name: 'Balón 10 kg',
  weightKg: 10,
  listPriceCents: 4000,
  unitPriceCents: 4000,
  discountCents: 0,
  promotionId: null,
  promotionTitle: null,
});

describe('planRepeat', () => {
  it('asks again for what is still sold, without copying any price', async () => {
    const plan = await planRepeat('d1', [line('p00', 'refill', 2)], () =>
      Promise.resolve([product('p00', null)]),
    );
    expect(plan).toEqual({ cart: 'p00-refill-2', dropped: [] });
  });

  it('reports what is no longer sold and keeps the rest', async () => {
    const plan = await planRepeat(
      'd1',
      [line('p00', 'refill', 1), line('p01', 'full', 1), line('p02', 'refill', 1)],
      () => Promise.resolve([product('p00', null), product('p01', null)]),
    );
    expect(plan.cart).toBe('p00-refill-1');
    expect(plan.dropped.map((d) => `${d.productId}:${d.saleMode}`)).toEqual([
      'p01:full',
      'p02:refill',
    ]);
  });

  it('leaves an empty cart when nothing is sold any more', async () => {
    const plan = await planRepeat('d1', [line('p00', 'refill', 1)], () => Promise.resolve([]));
    expect(plan.cart).toBe('');
    expect(plan.dropped).toHaveLength(1);
  });
});
