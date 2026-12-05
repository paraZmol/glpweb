import { describe, expect, it } from 'vitest';
import { lineOf } from '../../../tests/support/order-fixtures';
import { acceptShortage, shortageMessage } from './accept-shortage';

describe('acceptShortage', () => {
  const lines = [lineOf({ quantity: 3 }), lineOf({ productId: 'p01', quantity: 1 })];

  it('is empty when the approved load covers the order', () => {
    expect(acceptShortage(lines, { p00: 3, p01: 5 })).toEqual([]);
  });

  it('counts what is missing, by product, with the name of the order line', () => {
    expect(acceptShortage(lines, { p00: 1 })).toEqual([
      { name: expect.any(String), missing: 2 },
      { name: expect.any(String), missing: 1 },
    ]);
  });

  it('treats a shift without an approved load as having nothing', () => {
    expect(acceptShortage(lines, null)).toHaveLength(2);
  });
});

describe('shortageMessage', () => {
  it('is null when nothing is missing', () => {
    expect(shortageMessage([])).toBeNull();
  });

  it('speaks of one or many balloons', () => {
    expect(shortageMessage([{ name: 'Balón 10 kg', missing: 1 }])).toContain(
      'Te faltan 1 balón de Balón 10 kg',
    );
    expect(shortageMessage([{ name: 'Balón 10 kg', missing: 2 }])).toContain('2 balones');
    expect(
      shortageMessage([
        { name: 'A', missing: 1 },
        { name: 'B', missing: 1 },
      ]),
    ).toContain('y de otros productos');
  });
});
