// PLAN 6.5: a position older than 60 s, or of a device that disconnected, is never shown as
// current.
import { describe, expect, it } from 'vitest';
import { freshnessOf } from './freshness';

const AT = new Date('2026-12-16T15:00:00.000Z');
const later = (seconds: number) => new Date(AT.getTime() + seconds * 1000);

describe('freshnessOf', () => {
  it.each([0, 59, 60])('is live %i s after a connected device wrote it', (seconds) => {
    expect(freshnessOf({ at: AT, online: true }, later(seconds))).toEqual({ kind: 'live' });
  });

  it.each([
    [60.001, 1],
    [119, 1],
    [120, 2],
    [3600, 60],
  ])('is stale %s s after (%i min)', (seconds, minutes) => {
    expect(freshnessOf({ at: AT, online: true }, later(seconds))).toEqual({
      kind: 'stale',
      since: AT,
      minutes,
    });
  });

  it('is stale at once when the device disconnected', () => {
    expect(freshnessOf({ at: AT, online: false }, later(5))).toEqual({
      kind: 'stale',
      since: AT,
      minutes: 0,
    });
  });

  it('takes a position from the future as just written', () => {
    expect(freshnessOf({ at: later(90), online: true }, AT)).toEqual({ kind: 'live' });
  });
});
