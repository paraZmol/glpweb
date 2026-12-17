import {
  type DataSnapshot,
  get,
  limitToFirst,
  onDisconnect,
  onValue,
  orderByKey,
  type Query,
  query,
  ref,
  remove,
  update,
} from 'firebase/database';
import { MAX_LISTENED_LOCATIONS } from '../domain/tracking/constants';
import type {
  DriverLocation,
  GpsFix,
  LocationState,
  TrackedPosition,
} from '../domain/tracking/position';
import type { Unsubscribe } from './live';
import { realtimePaths } from './paths';
import {
  locationEntryOf,
  parseDriverLocation,
  parseDriverLocations,
  parseTrackedPosition,
  trackingEntryOf,
} from './position-converters';
import { heldDatabase, holdRealtime, isRealtimeConnected } from './realtime';
import { guardedRealtime, toRealtimeError } from './realtime-errors';

// Live positions in Realtime Database (PLAN 6.1, §11 2026-12-16; tracking-pwa §2). Every
// function holds the connection only while it works or listens (src/data/realtime.ts). The keys
// come from Firestore: `tracking-keys-repo.ts` for the distributor, `order-tracking-repo.ts` for
// an order. Positions are never stored as history (privacy, quota).

/** Where a driver publishes: its distributor's key and, while on the road, the order's. */
export interface PublishTarget {
  distributorId: string;
  locationsKey: string;
  /** `trackingKeyToPublish`: only on the road (`onTheWay`, `arrived`) and never on pause. */
  trackingKey: string | null;
}

/** `offline`: the connection was down, so nothing was queued to arrive later as if current. */
export type PublishOutcome = 'published' | 'offline';

export interface Publisher {
  /** One reading already filtered (`publishableFixOf`) and judged due (`shouldPublish`). */
  publish(target: PublishTarget, fix: GpsFix, state: LocationState): Promise<PublishOutcome>;
  /**
   * At the end of the shift: removes its entries and pointers, and lets the connection go. Call
   * it before signing out: once signed out the rules refuse the removal and the entry stays
   * until it is orphaned (§11 2026-12-16).
   */
  stop(): Promise<void>;
}

interface Placement {
  /** `{d}/{key}` of its entry in /locations. */
  location: string | null;
  tracking: string | null;
}

const locationPathOf = (at: string, uid: string) => `locations/${at}/${uid}`;
const pointerPathOf = (uid: string, field: keyof Placement) =>
  `${realtimePaths.publisher(uid)}/${field}`;

function readPlacement(raw: unknown): Placement {
  const pointer = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return { location: text(pointer.location), tracking: text(pointer.tracking) };
}

/**
 * Starts publishing the positions of `uid` (a driver whose shift is out): holds the connection
 * until `stop`. Picks up where a previous session left its entries, so the first publication
 * cleans them. Throws `PermissionDeniedError` (not a Google session) or what the network throws.
 * Each publication is one write of a few hundred bytes, two while on the road; Realtime
 * Database bills no writes.
 */
export async function startPublishing(uid: string): Promise<Publisher> {
  const release = holdRealtime();
  try {
    const pointer = await get(ref(heldDatabase(), realtimePaths.publisher(uid)));
    return new RealtimePublisher(uid, readPlacement(pointer.val()), release);
  } catch (error) {
    release();
    throw toRealtimeError(error);
  }
}

class RealtimePublisher implements Publisher {
  private armed: Placement = { location: null, tracking: null };
  private stopped = false;

  constructor(
    private readonly uid: string,
    private current: Placement,
    private readonly release: () => void,
  ) {}

  /**
   * The position of the distributor and the tracking of the order go in two writes (§11
   * 2026-12-16): a refusal of one never takes the other with it, so the office keeps seeing the
   * driver whatever happens to the tracking.
   */
  async publish(target: PublishTarget, fix: GpsFix, state: LocationState) {
    if (this.stopped) throw new Error('Publisher used after stop()');
    if (!isRealtimeConnected()) return 'offline' as const;
    const location = `${target.distributorId}/${target.locationsKey}`;
    await this.write({
      ...this.leaveLocation(location),
      [locationPathOf(location, this.uid)]: locationEntryOf(fix, state),
      [pointerPathOf(this.uid, 'location')]: location,
    });
    this.current = { ...this.current, location };
    await this.arm('location', location);
    const writes = this.trackingWrites(target.trackingKey, fix);
    if (Object.keys(writes).length > 0) await this.write(writes);
    this.current = { ...this.current, tracking: target.trackingKey };
    await this.arm('tracking', target.trackingKey);
    return 'published' as const;
  }

  async stop() {
    if (this.stopped) return;
    this.stopped = true;
    try {
      await this.disarm('location', null);
      await this.disarm('tracking', null);
      const writes = { ...this.leaveLocation(null), ...this.trackingWrites(null, null) };
      if (Object.keys(writes).length > 0) await this.write(writes);
    } finally {
      this.release();
    }
  }

  private write(writes: Record<string, unknown>) {
    return guardedRealtime(() => update(ref(heldDatabase()), writes));
  }

  /** Removes the entry it had elsewhere (another key, another distributor). */
  private leaveLocation(next: string | null): Record<string, unknown> {
    const previous = this.current.location;
    if (previous === null || previous === next) return {};
    return {
      [locationPathOf(previous, this.uid)]: null,
      ...(next === null ? { [pointerPathOf(this.uid, 'location')]: null } : {}),
    };
  }

  /** Its entry under the order it carries now, and the removal of the one it had before. */
  private trackingWrites(next: string | null, fix: GpsFix | null): Record<string, unknown> {
    const writes: Record<string, unknown> = {};
    const previous = this.current.tracking;
    if (previous !== null && previous !== next) {
      writes[realtimePaths.orderTracking(previous, this.uid)] = null;
    }
    if (next !== null && fix !== null) {
      writes[realtimePaths.orderTracking(next, this.uid)] = trackingEntryOf(fix);
      writes[pointerPathOf(this.uid, 'tracking')] = next;
    } else if (previous !== null) {
      writes[pointerPathOf(this.uid, 'tracking')] = null;
    }
    return writes;
  }

  private pathOf(field: keyof Placement, at: string) {
    return field === 'location'
      ? locationPathOf(at, this.uid)
      : realtimePaths.orderTracking(at, this.uid);
  }

  /** What the server writes if this device disconnects: that entry marked offline. */
  private async arm(field: keyof Placement, at: string | null) {
    await this.disarm(field, at);
    if (at === null || this.armed[field] === at) return;
    const path = this.pathOf(field, at);
    await guardedRealtime(() => onDisconnect(ref(heldDatabase(), path)).update({ online: false }));
    this.armed[field] = at;
  }

  /** Cancels what was armed for `field` unless it is still `keep`. */
  private async disarm(field: keyof Placement, keep: string | null) {
    const armed = this.armed[field];
    if (armed === null || armed === keep) return;
    const path = this.pathOf(field, armed);
    await guardedRealtime(() => onDisconnect(ref(heldDatabase(), path)).cancel());
    this.armed[field] = null;
  }
}

/**
 * Listens to a query or a node while holding the connection; the returned function (and a
 * failure) stops listening and lets the connection go. Failures arrive translated.
 */
function watchHeld<T>(
  target: (db: ReturnType<typeof heldDatabase>) => Query,
  parse: (snapshot: DataSnapshot) => T,
  onChange: (value: T) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const release = holdRealtime();
  let stopped = false;
  const stop = onValue(
    target(heldDatabase()),
    (snapshot) => {
      if (!stopped) onChange(parse(snapshot));
    },
    (error) => {
      if (stopped) return;
      stopped = true;
      release();
      onError(toRealtimeError(error));
    },
  );
  return () => {
    if (stopped) return;
    stopped = true;
    stop();
    release();
  };
}

/**
 * Every position of the drivers of `d` under its key, while a map of the office is open; up to
 * `MAX_LISTENED_LOCATIONS`. Draw only the drivers it knows (`visibleLocations`) and mark the
 * old ones (`freshnessOf`). Cost: no billed reads; the data of every change is downloaded.
 */
export function watchDistributorLocations(
  d: string,
  locationsKey: string,
  onChange: (locations: DriverLocation[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchHeld(
    (db) =>
      query(
        ref(db, realtimePaths.locations(d, locationsKey)),
        orderByKey(),
        limitToFirst(MAX_LISTENED_LOCATIONS),
      ),
    (snapshot) => parseDriverLocations(snapshot.val()),
    onChange,
    onError,
  );
}

/** The position of one driver of `d` (null while it has none). */
export function watchDriverLocation(
  where: { distributorId: string; locationsKey: string; driverUid: string },
  onChange: (location: DriverLocation | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const path = realtimePaths.driverLocation(
    where.distributorId,
    where.locationsKey,
    where.driverUid,
  );
  return watchHeld(
    (db) => ref(db, path),
    (snapshot) => parseDriverLocation(where.driverUid, snapshot.val()),
    onChange,
    onError,
  );
}

/**
 * The tracking of an order: the entry of the driver the order names under the key of its
 * `OrderTracking` (null while there is none). Show it only through `shownTracking`, which also
 * hides it once the order leaves the road.
 */
export function watchOrderTracking(
  where: { trackingKey: string; driverUid: string },
  onChange: (position: TrackedPosition | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchHeld(
    (db) => ref(db, realtimePaths.orderTracking(where.trackingKey, where.driverUid)),
    (snapshot) => parseTrackedPosition(where.driverUid, snapshot.val()),
    onChange,
    onError,
  );
}

/**
 * How far this device's clock is behind the server's, in milliseconds, while something else
 * holds the connection: add it to `Date.now()` before judging a position old (`freshnessOf`).
 */
export function watchServerTimeOffset(onChange: (offsetMs: number) => void): Unsubscribe {
  return watchHeld(
    (db) => ref(db, realtimePaths.serverTimeOffset()),
    (snapshot) => {
      const offset: unknown = snapshot.val();
      return typeof offset === 'number' ? offset : 0;
    },
    onChange,
    () => onChange(0),
  );
}

/**
 * Removes these entries of `d` under `key`, one by one; returns how many went. The rules let
 * anyone holding the key remove only an entry disconnected for more than 2 min or orphaned (§11
 * 2026-12-16), so pick them with `orphanedLocations` (a map of the office when it opens) or
 * `leftUnderOldKey` (right after renewing the key). Best effort: an entry that came back to life
 * meanwhile is refused and stays.
 */
export async function removeLocations(
  d: string,
  key: string,
  driverUids: readonly string[],
): Promise<number> {
  if (driverUids.length === 0) return 0;
  const release = holdRealtime();
  try {
    const results = await Promise.allSettled(
      driverUids.map((uid) =>
        guardedRealtime(() =>
          remove(ref(heldDatabase(), realtimePaths.driverLocation(d, key, uid))),
        ),
      ),
    );
    return results.filter((result) => result.status === 'fulfilled').length;
  } finally {
    release();
  }
}

/**
 * The entry of the driver under the key of an order's tracking, once (null when there is none):
 * to clean a tracking left behind (`isTrackingLeftBehind`).
 */
export async function readOrderTracking(where: {
  trackingKey: string;
  driverUid: string;
}): Promise<TrackedPosition | null> {
  const release = holdRealtime();
  try {
    const snapshot = await guardedRealtime(() =>
      get(ref(heldDatabase(), realtimePaths.orderTracking(where.trackingKey, where.driverUid))),
    );
    return parseTrackedPosition(where.driverUid, snapshot.val());
  } finally {
    release();
  }
}

/**
 * Removes the entry of the driver under the key of an order's tracking. The rules let anyone
 * holding the key remove it only once orphaned (§11 2026-12-16): check it with
 * `isTrackingLeftBehind` first. Throws `PermissionDeniedError` if it is not.
 */
export async function removeOrderTracking(where: {
  trackingKey: string;
  driverUid: string;
}): Promise<void> {
  const release = holdRealtime();
  try {
    await guardedRealtime(() =>
      remove(ref(heldDatabase(), realtimePaths.orderTracking(where.trackingKey, where.driverUid))),
    );
  } finally {
    release();
  }
}

/**
 * Every readable entry of `d` under `key`, once (up to `MAX_LISTENED_LOCATIONS`): to clean an
 * old key right after renewing it (`leftUnderOldKey`).
 */
export async function readLocations(d: string, key: string): Promise<DriverLocation[]> {
  const release = holdRealtime();
  try {
    const snapshot = await guardedRealtime(() =>
      get(
        query(
          ref(heldDatabase(), realtimePaths.locations(d, key)),
          orderByKey(),
          limitToFirst(MAX_LISTENED_LOCATIONS),
        ),
      ),
    );
    return parseDriverLocations(snapshot.val());
  } finally {
    release();
  }
}
