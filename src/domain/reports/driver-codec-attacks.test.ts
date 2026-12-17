// rules-breaker, phase 8: a drivers text the rules accept (it matches the pattern and the length
// cap) but written by a modified client. The rules cannot tell a uid from a word nor count the
// entries, so the decoder of the app must not crash, pollute objects or hang on such a text.
import { describe, expect, it } from 'vitest';
import { MAX_SUMMARY_DRIVERS } from './constants';
import { WAIT_BANDS } from './delivery-stats';
import { decodeDrivers, DRIVERS_TEXT_PATTERN, MAX_DRIVERS_TEXT_LENGTH } from './driver-codec';
import { mergeOperation, summarizeOperation } from './operations';
import { DAY } from './test-fixtures';

/** One entry of the text: `delivered` deliveries of 20 minutes, all on time. */
const entry = (uid: string, delivered = 1) =>
  `${uid}:${delivered},${delivered},${delivered},${20 * delivered},${Array.from(
    { length: WAIT_BANDS },
    (_, band) => (band === 4 ? delivered : 0),
  ).join(',')};`;

const dayWith = (text: string) => ({
  ...summarizeOperation(DAY, []),
  drivers: decodeDrivers(text),
});

describe('a drivers text that names a property every object inherits', () => {
  it.each([
    'constructor',
    'toString',
    'hasOwnProperty',
    'valueOf',
    '__proto__',
    '__defineGetter__',
  ])('drops the uid %s and still merges the days', (uid) => {
    const text = entry(uid) + entry('driver-1');
    expect(DRIVERS_TEXT_PATTERN.test(text)).toBe(true);
    const drivers = decodeDrivers(text);
    expect(Object.keys(drivers)).toEqual(['driver-1']);
    expect(Object.getPrototypeOf(drivers)).toBe(Object.prototype);
    const report = mergeOperation([dayWith(text), dayWith(text)]);
    expect(Object.keys(report.drivers)).toEqual(['driver-1']);
    expect(report.delivery.delivered).toBe(2);
    expect(({} as Record<string, unknown>).delivered).toBeUndefined();
  });
});

describe('a drivers text over the caps of the app', () => {
  it(`reads at most ${MAX_SUMMARY_DRIVERS} drivers of a text with hundreds`, () => {
    const many = Array.from({ length: 700 }, (_, i) => entry(`d${i}`)).join('');
    expect(many.length).toBeLessThanOrEqual(MAX_DRIVERS_TEXT_LENGTH);
    expect(DRIVERS_TEXT_PATTERN.test(many)).toBe(true);
    expect(Object.keys(decodeDrivers(many))).toHaveLength(MAX_SUMMARY_DRIVERS);
  });

  it('keeps the first entry of a repeated uid instead of the last', () => {
    const drivers = decodeDrivers(entry('driver-1', 2) + entry('driver-1', 9));
    expect(drivers['driver-1']?.delivered).toBe(2);
  });

  it('merges the largest figures without losing precision', () => {
    const nines = Array.from({ length: WAIT_BANDS + 4 }, () => '9'.repeat(9)).join(',');
    const text = Array.from({ length: MAX_SUMMARY_DRIVERS }, (_, i) => `d${i}:${nines};`).join('');
    const days = Array.from({ length: 31 }, () => dayWith(text));
    const report = mergeOperation(days);
    expect(Number.isSafeInteger(report.delivery.delivered)).toBe(true);
    expect(report.delivery.averageMinutes).not.toBeNull();
  });
});

describe('a text near the length cap does not hang the decoder', () => {
  const longUid = 'u'.repeat(128);
  const nines = Array.from({ length: WAIT_BANDS + 4 }, () => '9'.repeat(9)).join(',');

  it.each([
    [
      'valid, the longest entries',
      Array.from({ length: 107 }, () => `${longUid}:${nines};`).join(''),
    ],
    ['valid entries and a broken tail', `${`${longUid}:${nines};`.repeat(106)}${longUid}:${nines}`],
    ['one uid without its colon', 'a'.repeat(MAX_DRIVERS_TEXT_LENGTH)],
    ['digits without a separator', `a:${'9'.repeat(MAX_DRIVERS_TEXT_LENGTH - 2)}`],
    ['commas everywhere', `a:${',9'.repeat(22_000)}`],
    ['entries one band short', `${`${longUid}:${nines.slice(10)};`.repeat(110)}`],
  ])('decodes %s in well under a second', (_label, text) => {
    const started = performance.now();
    decodeDrivers(text);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
