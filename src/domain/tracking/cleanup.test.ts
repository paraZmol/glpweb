// PLAN 6.1 (§11 2026-12-16): orphaned positions are removed, live ones never by someone else.
import { describe, expect, it } from 'vitest';
import { leftUnderOldKey, isOrphaned, orphanedLocations } from './cleanup';
import { ORPHAN_AFTER_SECONDS } from './constants';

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

describe('leftUnderOldKey', () => {
  it('takes the disconnected and the orphaned, never a live one', () => {
    const all = [
      entry('live', true, 10),
      entry('off', false, 120),
      entry('stuck', true, ORPHAN_AFTER_SECONDS + 5),
    ];
    expect(leftUnderOldKey(all, NOW).map((l) => l.driverUid)).toEqual(['off', 'stuck']);
  });
});
