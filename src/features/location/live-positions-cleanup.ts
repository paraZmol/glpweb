import { leftUnderOldKey, orphanedLocations } from '../../domain/tracking/cleanup';
import type { DriverLocation } from '../../domain/tracking/position';

// Cleaning the live positions (PLAN 6.1, §11 2026-12-16). Realtime Database is loaded on demand
// (dynamic import), so a screen that only calls these does not carry it until it is needed.

/**
 * Right after the owner renewed the key of `d` (switching someone off, or by hand): removes
 * every position left disconnected or orphaned under the old key. Connected drivers move to the
 * new key by themselves. Returns how many went. Throws what the network throws.
 */
export async function clearLeftUnderOldKey(d: string, oldKey: string): Promise<number> {
  const { readLocations, removeLocations } = await import('../../data/positions-repo');
  const left = leftUnderOldKey(await readLocations(d, oldKey), new Date());
  return removeLocations(
    d,
    oldKey,
    left.map((location) => location.driverUid),
  );
}

/**
 * For a map of the office when it opens: removes the orphaned positions among those it got
 * (`watchDistributorLocations`), apps that never closed their shift. `now` is the server's time
 * as this device estimates it (`watchServerTimeOffset`). Best effort; returns how many went.
 */
export async function clearOrphanedLocations(
  d: string,
  key: string,
  locations: readonly DriverLocation[],
  now: Date,
): Promise<number> {
  const orphaned = orphanedLocations(locations, now);
  if (orphaned.length === 0) return 0;
  const { removeLocations } = await import('../../data/positions-repo');
  return removeLocations(
    d,
    key,
    orphaned.map((location) => location.driverUid),
  );
}
