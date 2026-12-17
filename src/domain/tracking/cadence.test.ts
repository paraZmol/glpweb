// PLAN 6.1: every 5 s and 10 m with an order, every 30 s without one, nothing on pause.
import { describe, expect, it } from 'vitest';
import { type LastPublished, shouldPublish } from './cadence';
import type { GpsFix, LocationState } from './position';

const AT = new Date('2026-12-16T15:00:00.000Z');
const later = (seconds: number) => new Date(AT.getTime() + seconds * 1000);

const FIX: GpsFix = {
  point: { lat: -12.0464, lng: -77.0428 },
  accuracyMeters: 8,
  headingDegrees: null,
  speedMetersPerSecond: null,
};
// About 11 m and 5.5 m north of FIX (a thousandth of a degree of latitude is ~111 m).
const MOVED_11M = { ...FIX, point: { lat: -12.0463, lng: -77.0428 } };
const MOVED_5M = { ...FIX, point: { lat: -12.04635, lng: -77.0428 } };

const lastAs = (state: LocationState): LastPublished => ({ at: AT, fix: FIX, state });

describe('shouldPublish', () => {
  it.each(['free', 'busy', 'paused'] as const)('publishes the first reading (%s)', (state) => {
    expect(shouldPublish({ last: null, fix: FIX, state, now: AT })).toBe(true);
  });

  it.each([
    [5, MOVED_11M, true],
    [4.9, MOVED_11M, false],
    [5, MOVED_5M, false],
    [29, FIX, false],
    [30, FIX, true],
  ])('with an order, %s s later and moved as given → %s', (seconds, fix, expected) => {
    expect(shouldPublish({ last: lastAs('busy'), fix, state: 'busy', now: later(seconds) })).toBe(
      expected,
    );
  });

  it.each([
    [5, MOVED_11M, false],
    [29.9, MOVED_11M, false],
    [30, FIX, true],
  ])('without an order, %s s later → %s', (seconds, fix, expected) => {
    expect(shouldPublish({ last: lastAs('free'), fix, state: 'free', now: later(seconds) })).toBe(
      expected,
    );
  });

  it('publishes a change of state at once', () => {
    expect(shouldPublish({ last: lastAs('free'), fix: FIX, state: 'busy', now: later(2) })).toBe(
      true,
    );
  });

  it.each(['free', 'busy'] as const)('marks the pause once, coming from %s', (state) => {
    expect(shouldPublish({ last: lastAs(state), fix: FIX, state: 'paused', now: later(3) })).toBe(
      true,
    );
  });

  it.each([3, 30, 600])('publishes nothing more on pause (%i s later)', (seconds) => {
    const question = { last: lastAs('paused'), fix: MOVED_11M, now: later(seconds) };
    expect(shouldPublish({ ...question, state: 'paused' })).toBe(false);
  });

  it.each([0, 1.99])('never writes twice within 2 s, not even a new state (%s s)', (seconds) => {
    expect(
      shouldPublish({ last: lastAs('free'), fix: MOVED_11M, state: 'busy', now: later(seconds) }),
    ).toBe(false);
  });

  it('waits for the gap when the clock went back', () => {
    expect(
      shouldPublish({ last: lastAs('busy'), fix: MOVED_11M, state: 'busy', now: later(-60) }),
    ).toBe(false);
  });
});
