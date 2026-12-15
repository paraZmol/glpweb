import { describe, expect, it } from 'vitest';
import { newOrdersText, sameIds, splitHeld } from './held-orders';

const orders = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('orders held back while another one is read', () => {
  it('draws the orders the board already had and counts the ones that wait', () => {
    expect(splitHeld(orders, new Set(['a', 'c']))).toEqual({
      shown: [{ id: 'a' }, { id: 'c' }],
      held: 1,
    });
    expect(splitHeld(orders, new Set(['a', 'b', 'c', 'gone']))).toMatchObject({ held: 0 });
  });

  it('says how many are new, in the singular and the plural', () => {
    expect(newOrdersText(1)).toBe('Hay 1 pedido nuevo.');
    expect(newOrdersText(3)).toBe('Hay 3 pedidos nuevos.');
  });

  it('compares the ids drawn with the orders that arrived', () => {
    expect(sameIds(new Set(['a', 'b', 'c']), orders)).toBe(true);
    expect(sameIds(new Set(['a', 'b']), orders)).toBe(false);
    expect(sameIds(new Set(['a', 'b', 'x']), orders)).toBe(false);
  });
});
