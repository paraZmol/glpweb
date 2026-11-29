// PLAN 5.1–5.2 (minimum brought forward on 2026-11-22): the load of a shift.
import { describe, expect, it } from 'vitest';
import { vehicleSnapshotOf } from '../vehicles/load';
import { MAX_LOAD_PRODUCTS, MAX_LOAD_UNITS } from './constants';
import { loadIssue, loadLines, plantShortfall, remainingLoad, tidyLoad } from './load';
import { MOTO, TRUCK } from './test-fixtures';

const truck = vehicleSnapshotOf(TRUCK);
const moto = vehicleSnapshotOf(MOTO);

describe('loadLines and tidyLoad', () => {
  it('lists the load by product id', () => {
    expect(loadLines({ p03: 1, p00: 2 })).toEqual([
      { productId: 'p00', quantity: 2 },
      { productId: 'p03', quantity: 1 },
    ]);
  });

  it('drops the products left at zero', () => {
    expect(tidyLoad({ p00: 2, p01: 0 })).toEqual({ p00: 2 });
  });
});

describe('loadIssue', () => {
  it('accepts a load that fits the vehicle exactly', () => {
    expect(loadIssue({ p00: 2, p01: 1 }, moto)).toBeNull();
  });

  it(`accepts ${MAX_LOAD_PRODUCTS} products`, () => {
    const load = Object.fromEntries(
      Array.from({ length: MAX_LOAD_PRODUCTS }, (_, i) => [`p0${i}`, 1]),
    );
    expect(loadIssue(load, truck)).toBeNull();
  });

  it.each([
    ['nothing', {}, 'empty'],
    [
      `more than ${MAX_LOAD_PRODUCTS} products`,
      Object.fromEntries(Array.from({ length: MAX_LOAD_PRODUCTS + 1 }, (_, i) => [`p0${i}`, 1])),
      'tooManyProducts',
    ],
    ['a slot that is not a product', { x00: 1 }, 'invalidLine'],
    ['half a cylinder', { p00: 1.5 }, 'invalidLine'],
    ['a negative quantity', { p00: -1 }, 'invalidLine'],
    [`more than ${MAX_LOAD_UNITS} of one product`, { p00: MAX_LOAD_UNITS + 1 }, 'invalidLine'],
  ])('refuses %s', (_case, load, issue) => {
    expect(loadIssue(load, truck)).toBe(issue);
  });

  it('refuses more cylinders than the copy of the vehicle carries (glp-domain §5)', () => {
    expect(loadIssue({ p00: 2, p01: 2 }, moto)).toBe('overCapacity');
  });
});

describe('remainingLoad (glp-domain §2: approved − delivered, computed)', () => {
  it('takes away every delivered unit, refill or full, by product', () => {
    const delivered = [
      { productId: 'p00', quantity: 2 },
      { productId: 'p00', quantity: 1 },
      { productId: 'p01', quantity: 1 },
    ];
    expect(remainingLoad({ p00: 6, p01: 1, p03: 2 }, delivered)).toEqual({
      p00: 3,
      p01: 0,
      p03: 2,
    });
  });

  it('never goes below zero', () => {
    expect(remainingLoad({ p00: 1 }, [{ productId: 'p00', quantity: 3 }])).toEqual({ p00: 0 });
  });
});

describe('plantShortfall', () => {
  it('names the products the plant cannot cover', () => {
    expect(plantShortfall({ p00: 5, p01: 2, p03: 1 }, { p00: 5, p01: 1 })).toEqual(['p01', 'p03']);
  });

  it('is empty when the plant holds it all', () => {
    expect(plantShortfall({ p00: 5 }, { p00: 5 })).toEqual([]);
  });
});
