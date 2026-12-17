import { ORPHAN_AFTER_SECONDS } from './constants';
import type { DriverLocation } from './position';

const MS_PER_SECOND = 1000;

type Stored = Pick<DriverLocation, 'driverUid' | 'online' | 'at'>;

/**
 * Whether the position was written more than `ORPHAN_AFTER_SECONDS` ago (PLAN 6.1, §11
 * 2026-12-16). `now` is the server's time as this device estimates it, as in `freshnessOf`.
 */
export function isOrphaned(location: Pick<Stored, 'at'>, now: Date): boolean {
  return now.getTime() - location.at.getTime() > ORPHAN_AFTER_SECONDS * MS_PER_SECOND;
}

/** What a map of the office removes when it opens: the orphaned positions. */
export function orphanedLocations<T extends Stored>(locations: readonly T[], now: Date): T[] {
  return locations.filter((location) => isOrphaned(location, now));
}

/**
 * What the owner's app removes under the old key right after renewing it: every position whose
 * device is disconnected or orphaned. A connected driver moves to the new key by itself on its
 * next publication; the rules let nobody else remove a live position.
 */
export function leftUnderOldKey<T extends Stored>(locations: readonly T[], now: Date): T[] {
  return locations.filter((location) => !location.online || isOrphaned(location, now));
}
