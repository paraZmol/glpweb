import { isOnTheRoad, type OrderStatus } from '../orders/status';
import { OFFLINE_REMOVABLE_AFTER_SECONDS, ORPHAN_AFTER_SECONDS } from './constants';
import type { DriverLocation, TrackedPosition } from './position';

const MS_PER_SECOND = 1000;

type Stored = Pick<DriverLocation, 'driverUid' | 'online' | 'at'>;

const ageInSeconds = (location: Pick<Stored, 'at'>, now: Date) =>
  (now.getTime() - location.at.getTime()) / MS_PER_SECOND;

/**
 * Whether the position was written more than `ORPHAN_AFTER_SECONDS` ago (PLAN 6.1, §11
 * 2026-12-16). `now` is the server's time as this device estimates it, as in `freshnessOf`.
 */
export function isOrphaned(location: Pick<Stored, 'at'>, now: Date): boolean {
  return ageInSeconds(location, now) > ORPHAN_AFTER_SECONDS;
}

/**
 * Whether someone else holding the key may remove this position, as the rules decide: its device
 * is disconnected for more than `OFFLINE_REMOVABLE_AFTER_SECONDS`, or it is orphaned.
 */
export function isRemovableByOthers(location: Stored, now: Date): boolean {
  const disconnectedLongEnough =
    !location.online && ageInSeconds(location, now) > OFFLINE_REMOVABLE_AFTER_SECONDS;
  return disconnectedLongEnough || isOrphaned(location, now);
}

/** What a map of the office removes when it opens: the orphaned positions. */
export function orphanedLocations<T extends Stored>(locations: readonly T[], now: Date): T[] {
  return locations.filter((location) => isOrphaned(location, now));
}

/**
 * What the owner's app removes under the old key right after renewing it: every position the
 * rules let it remove (`isRemovableByOthers`). A connected driver moves to the new key by itself
 * on its next publication; the rules let nobody else remove a live position.
 */
export function leftUnderOldKey<T extends Stored>(locations: readonly T[], now: Date): T[] {
  return locations.filter((location) => isRemovableByOthers(location, now));
}

/**
 * Whether the customer's screen removes the tracking entry its order left behind: the order is no
 * longer on the road and the entry is orphaned (the driver's app never removed it). The rules let
 * anyone holding the key remove it then, and nobody reads it any more.
 */
export function isTrackingLeftBehind(
  status: OrderStatus,
  position: Pick<TrackedPosition, 'at'> | null,
  now: Date,
): boolean {
  return position !== null && !isOnTheRoad(status) && isOrphaned(position, now);
}
