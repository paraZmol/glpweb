// PLAN 10.2b-a — stored values as they go in the downloaded file.
import { doc, GeoPoint, getFirestore, Timestamp } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { describe, expect, it } from 'vitest';
import { toPlainRecord, toPlainValue } from './plain-json';

const AT = new Date('2026-03-10T15:00:00Z');

describe('toPlainValue', () => {
  it('writes a timestamp as ISO text', () => {
    expect(toPlainValue(Timestamp.fromDate(AT))).toBe('2026-03-10T15:00:00.000Z');
  });

  it('writes a point as latitude and longitude', () => {
    expect(toPlainValue(new GeoPoint(-12.05, -77.04))).toEqual({
      latitude: -12.05,
      longitude: -77.04,
    });
  });

  it('writes a reference as its path', () => {
    const db = getFirestore(initializeApp({ projectId: 'demo-plain-json' }, 'plain-json'));

    expect(toPlainValue(doc(db, 'distributors/d/orders/o1'))).toBe('distributors/d/orders/o1');
  });

  it.each([
    ['text with ñ and emoji', 'Ñandú 🚚', 'Ñandú 🚚'],
    ['an integer of cents', 10400, 10400],
    ['a boolean', false, false],
    ['null', null, null],
    ['a missing value', undefined, null],
  ])('keeps %s', (_case, value, plain) => {
    expect(toPlainValue(value)).toEqual(plain);
  });

  it('goes inside lists and maps', () => {
    const stamp = Timestamp.fromDate(AT);

    expect(toPlainValue([{ at: stamp, lines: [{ units: 2 }] }])).toEqual([
      { at: '2026-03-10T15:00:00.000Z', lines: [{ units: 2 }] },
    ]);
  });
});

describe('toPlainRecord', () => {
  it('converts every field of a document', () => {
    const data = { status: 'delivered', createdAt: Timestamp.fromDate(AT), note: null };

    expect(toPlainRecord(data)).toEqual({
      status: 'delivered',
      createdAt: '2026-03-10T15:00:00.000Z',
      note: null,
    });
  });
});
