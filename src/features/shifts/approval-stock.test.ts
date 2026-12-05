import { describe, expect, it } from 'vitest';
import { product } from '../../domain/orders/test-fixtures';
import { emptyPlantStock } from '../../domain/stock/plant-stock';
import { approvalLines } from './approval-stock';

describe('the load of a shift against the plant stock', () => {
  const products = [product('p00'), product('p01')];
  const stock = [{ ...emptyPlantStock('p00'), full: 5 }];

  it('puts the full cylinders of the plant beside each product and flags what falls short', () => {
    const lines = approvalLines({ p00: 5, p01: 1 }, products, stock);

    expect(lines).toMatchObject([
      { productId: 'p00', quantity: 5, plantFull: 5, isShort: false },
      { productId: 'p01', quantity: 1, plantFull: 0, isShort: true },
    ]);
  });

  it('names a product that left the catalogue by its slot', () => {
    expect(approvalLines({ p09: 1 }, products, [])[0]?.label).toBe('p09');
  });
});
