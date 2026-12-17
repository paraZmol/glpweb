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
// come from Firestore: `tracking-keys-repo.ts` for the distributor, the order's contact for its
// tracking. Positions are never stored as history (privacy, quota).

/** Where a driver publishes: its distributor's key and, while it carries an order, the order's. */
export interface PublishTarget {
  distributorId: string;
  locationsKey: string;
  trackingKey: string | null;
}

/** `offline`: the connection was down, so nothing was queued to arrive later as if current. */
export type PublishOutcome = 'published' | 'offline';

export interface Publisher {
  /** One reading already filtered (`publishableFixOf`) and judged due (`shouldPublish`). */
  publish(target: PublishTarget, fix: GpsFix, state: LocationState): Promise<PublishOutcome>;
  /** At the end of the shift: removes its entries and pointers, and lets the connection go. */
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
 * Each publication is one write of a few hundred bytes; Realtime Database bills no writes.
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

  async publish(target: PublishTarget, fix: GpsFix, state: LocationState) {
    if (this.stopped) throw new Error('Publisher used after stop()');
    if (!isRealtimeConnected()) return 'offline' as const;
    const next = {
      location: `${target.distributorId}/${target.locationsKey}`,
      tracking: target.trackingKey,
    };
    const writes: Record<string, unknown> = {
      ...this.leaveLocation(next.location),
      [locationPathOf(next.location, this.uid)]: locationEntryOf(fix, state),
      [pointerPathOf(this.uid, 'location')]: next.location,
      ...(await this.trackingWrites(next.tracking, fix)),
    };
    await guardedRealtime(() => update(ref(heldDatabase()), writes));
    this.current = next;
    await this.armDisconnection();
    return 'published' as const;
  }

  async stop() {
    if (this.stopped) return;
    this.stopped = true;
    try {
      await this.disarm('location', null);
      await this.disarm('tracking', null);
      const writes = { ...this.leaveLocation(null), ...(await this.trackingWrites(null, null)) };
      if (Object.keys(writes).length > 0) {
        await guardedRealtime(() => update(ref(heldDatabase()), writes));
      }
    } finally {
      this.release();
    }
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

  /**
   * The tracking of the order it carries now, and the removal of the previous one, unless
   * another driver took it over (a reassigned order: that entry is no longer this driver's).
   */
  private async trackingWrites(next: string | null, fix: GpsFix | null) {
    const writes: Record<string, unknown> = {};
    const previous = this.current.tracking;
    if (previous !== null && previous !== next && (await this.stillWrites(previous))) {
      writes[realtimePaths.orderTracking(previous)] = null;
    }
    if (next !== null && fix !== null) {
      writes[realtimePaths.orderTracking(next)] = trackingEntryOf(fix, this.uid);
      writes[pointerPathOf(this.uid, 'tracking')] = next;
    } else if (previous !== null) {
      writes[pointerPathOf(this.uid, 'tracking')] = null;
    }
    return writes;
  }

  private async stillWrites(trackingKey: string): Promise<boolean> {
    const path = `${realtimePaths.orderTracking(trackingKey)}/driverUid`;
    const owner = await guardedRealtime(() => get(ref(heldDatabase(), path)));
    return owner.val() === this.uid;
  }

  /** What the server writes if this device disconnects: its entries marked offline. */
  private async armDisconnection() {
    const { location, tracking } = this.current;
    await this.disarm('location', location);
    await this.disarm('tracking', tracking);
    if (location !== null && this.armed.location !== location) {
      await this.arm(locationPathOf(location, this.uid));
      this.armed.location = location;
    }
    if (tracking !== null && this.armed.tracking !== tracking) {
      await this.arm(realtimePaths.orderTracking(tracking));
      this.armed.tracking = tracking;
    }
  }

  private arm(path: string) {
    return guardedRealtime(() => onDisconnect(ref(heldDatabase(), path)).update({ online: false }));
  }

  /** Cancels what was armed for `field` unless it is still `keep`. */
  private async disarm(field: keyof Placement, keep: string | null) {
    const armed = this.armed[field];
    if (armed === null || armed === keep) return;
    const path =
      field === 'location' ? locationPathOf(armed, this.uid) : realtimePaths.orderTracking(armed);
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
 * The tracking of an order by the key in its contact (null while there is none). Show it only
 * through `shownTracking`, which drops any driver the order does not name.
 */
export function watchOrderTracking(
  trackingKey: string,
  onChange: (position: TrackedPosition | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchHeld(
    (db) => ref(db, realtimePaths.orderTracking(trackingKey)),
    (snapshot) => parseTrackedPosition(snapshot.val()),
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
 * Removes everything left under an old key of `d`, right after the owner renewed it (switching
 * someone off, or `renewLocationsKey`): whoever kept the old key finds nothing. Every driver
 * moves to the new key on its next publication anyway; this covers those whose app is closed.
 */
export async function clearLocations(d: string, oldKey: string): Promise<void> {
  const release = holdRealtime();
  try {
    await guardedRealtime(() => remove(ref(heldDatabase(), realtimePaths.locations(d, oldKey))));
  } finally {
    release();
  }
}
