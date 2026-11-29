import { describe, expect, it, vi } from 'vitest';
import type { Product } from '../../domain/catalog/product';
import { OrderNotCreatedError } from '../../domain/orders/errors';
import { type OrderToPlace, placeCheckedOrder } from './place-order';

const product = (refill: number): Product => ({
  id: 'p00',
  brand: 'Marca Uno',
  brandColor: null,
  weightKg: 10,
  name: 'Balón 10 kg',
  refillPriceCents: refill,
  fullPriceCents: null,
  currency: 'PEN',
  active: true,
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const ORDER: OrderToPlace = {
  distributorId: 'd1',
  customerUid: 'u1',
  maxCylinders: 5,
  lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2 }],
  contact: {
    customerName: 'Z. Prueba',
    customerPhone: '900000001',
    address: { point: { lat: -12.04, lng: -77.04 }, line: 'Calle Uno 1', reference: null },
  },
  shownTotalCents: 9600,
};

describe('placeCheckedOrder', () => {
  it('sends the order when the catalogue still gives the total on screen', async () => {
    const place = vi.fn().mockResolvedValue('o1');
    const outcome = await placeCheckedOrder(ORDER, {
      readCatalog: () => Promise.resolve([product(4800)]),
      place,
    });
    expect(outcome).toEqual({ kind: 'placed', orderId: 'o1' });
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        distributorId: 'd1',
        customerUid: 'u1',
        customerName: 'Z. Prueba',
      }),
    );
  });

  it('sends nothing when a price moved, and hands back the new catalogue', async () => {
    const place = vi.fn();
    const fresh = [product(5000)];
    const outcome = await placeCheckedOrder(ORDER, {
      readCatalog: () => Promise.resolve(fresh),
      place,
    });
    expect(outcome).toEqual({ kind: 'changed', products: fresh });
    expect(place).not.toHaveBeenCalled();
  });

  it('sends nothing when the product left the sale', async () => {
    const place = vi.fn();
    const outcome = await placeCheckedOrder(ORDER, {
      readCatalog: () => Promise.resolve([]),
      place,
    });
    expect(outcome.kind).toBe('changed');
    expect(place).not.toHaveBeenCalled();
  });

  it('lets the refusal of the repository reach the screen', async () => {
    const refusal = new OrderNotCreatedError('aliveOrderExists');
    await expect(
      placeCheckedOrder(ORDER, {
        readCatalog: () => Promise.resolve([product(4800)]),
        place: () => Promise.reject(refusal),
      }),
    ).rejects.toBe(refusal);
  });
});
