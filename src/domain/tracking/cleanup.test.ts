// PLAN 6.1 (§11 2026-12-16): orphaned positions are removed, live ones never by someone else.
import { describe, expect, it } from 'vitest';
import {
  isOrphaned,
  isRemovableByOthers,
  isTrackingLeftBehind,
  leftUnderOldKey,
  orphanedLocations,
} from './cleanup';
import { OFFLINE_REMOVABLE_AFTER_SECONDS, ORPHAN_AFTER_SECONDS } from './constants';
import { ORDER_STATUSES } from '../orders/status';

const NOW = new Date('2026-12-16T15:00:00.000Z');
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);
const entry = (driverUid: string, online: boolean, secondsAgo: number) => ({
  driverUid,
  online,
  at: ago(secondsAgo),
});

describe('isOrphaned', () => {
  it.each([
    [ORPHAN_AFTER_SECONDS + 1, true],
    [ORPHAN_AFTER_SECONDS, false],
    [60, false],
    [-60, false],
  ])('a position written %i s ago → %s', (seconds, expected) => {
    expect(isOrphaned({ at: ago(seconds) }, NOW)).toBe(expected);
  });

  it('takes 12 hours as the limit, like the rules', () => {
    expect(ORPHAN_AFTER_SECONDS).toBe(43_200);
  });
});

describe('orphanedLocations', () => {
  it('keeps only the orphaned, connected or not', () => {
    const all = [
      entry('fresh', true, 30),
      entry('off-today', false, 3600),
      entry('stuck', true, ORPHAN_AFTER_SECONDS + 5),
      entry('gone', false, ORPHAN_AFTER_SECONDS + 5),
    ];
    expect(orphanedLocations(all, NOW).map((l) => l.driverUid)).toEqual(['stuck', 'gone']);
  });
});

describe('isRemovableByOthers (§11 2026-12-16: 2 min after disconnecting, like the rules)', () => {
  it.each([
    ['disconnected for more than 2 min', false, OFFLINE_REMOVABLE_AFTER_SECONDS + 1, true],
    ['disconnected just 2 min ago', false, OFFLINE_REMOVABLE_AFTER_SECONDS, false],
    ['disconnected a few seconds ago', false, 5, false],
    ['connected, an hour without writing', true, 3600, false],
    ['connected but orphaned', true, ORPHAN_AFTER_SECONDS + 1, true],
  ])('%s → %s', (_why, online, secondsAgo, expected) => {
    expect(isRemovableByOthers(entry('x', online, secondsAgo), NOW)).toBe(expected);
  });

  it('takes 2 minutes as the margin, like the rules (120000 ms)', () => {
    expect(OFFLINE_REMOVABLE_AFTER_SECONDS).toBe(120);
  });
});

describe('leftUnderOldKey', () => {
  it('takes the long disconnected and the orphaned, never a live or just cut one', () => {
    const all = [
      entry('live', true, 10),
      entry('cut', false, 30),
      entry('off', false, 121),
      entry('stuck', true, ORPHAN_AFTER_SECONDS + 5),
    ];
    expect(leftUnderOldKey(all, NOW).map((l) => l.driverUid)).toEqual(['off', 'stuck']);
  });
});

describe('isTrackingLeftBehind (§9, point c)', () => {
  const orphaned = { at: ago(ORPHAN_AFTER_SECONDS + 1) };

  it.each(ORDER_STATUSES.map((status) => [status, !['onTheWay', 'arrived'].includes(status)]))(
    'an orphaned entry of an order %s → %s',
    (status, expected) => {
      expect(isTrackingLeftBehind(status, orphaned, NOW)).toBe(expected);
    },
  );

  it('never a recent entry nor a missing one', () => {
    expect(isTrackingLeftBehind('delivered', { at: ago(ORPHAN_AFTER_SECONDS) }, NOW)).toBe(false);
    expect(isTrackingLeftBehind('delivered', null, NOW)).toBe(false);
  });
});
