// Security review 2026-12-16 (PLAN §11): the drivers of a stored day operation are one text the
// rules check whole, with a capped length.
import { describe, expect, it } from 'vitest';
import { MAX_SUMMARY_DRIVERS } from './constants';
import { decodeDrivers, DRIVERS_TEXT_PATTERN, encodeDrivers } from './driver-codec';
import { summarizeOperation } from './operations';
import { delivered, DAY } from './test-fixtures';

const drivers = summarizeOperation(DAY, [
  delivered(20),
  delivered(45),
  delivered(130, 'seed-repartidor_b'),
]).drivers;

describe('encodeDrivers', () => {
  it('reads back what it wrote', () => {
    expect(decodeDrivers(encodeDrivers(drivers))).toEqual(drivers);
  });

  it('writes one entry per driver, in order of uid, that matches the pattern', () => {
    const text = encodeDrivers(drivers) ?? '';
    expect(text.split(';').filter(Boolean)).toHaveLength(2);
    expect(text.startsWith('driver-1:2,2,1,65,')).toBe(true);
    expect(DRIVERS_TEXT_PATTERN.test(text)).toBe(true);
  });

  it('writes no driver as an empty text', () => {
    expect(encodeDrivers({})).toBe('');
  });

  it.each([
    ['a uid with other characters', { 'driver/1': drivers['driver-1']! }],
    ['a negative figure', { 'driver-1': { ...drivers['driver-1']!, units: -1 } }],
    ['a fractional figure', { 'driver-1': { ...drivers['driver-1']!, totalMinutes: 1.5 } }],
  ])('cannot write %s', (_label, bad) => {
    expect(encodeDrivers(bad)).toBeNull();
  });

  it('cannot write more drivers than the cap', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_SUMMARY_DRIVERS + 1 }, (_, i) => [`d${i}`, drivers['driver-1']!]),
    );
    expect(encodeDrivers(many)).toBeNull();
  });
});

describe('decodeDrivers', () => {
  it.each([
    ['not a text', { a: 1 }],
    ['a text off the pattern', 'driver-1:1,2;'],
    ['a text with a formula', '=1+1'],
  ])('reads %s as no driver', (_label, stored) => {
    expect(decodeDrivers(stored)).toEqual({});
  });
});
