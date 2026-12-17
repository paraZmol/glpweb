import { haversineKm } from '../geo/distance';
import {
  BUSY_MIN_METERS,
  BUSY_MIN_SECONDS,
  HEARTBEAT_SECONDS,
  MIN_PUBLISH_GAP_SECONDS,
} from './constants';
import type { GpsFix, LocationState } from './position';

const MS_PER_SECOND = 1000;
const METERS_PER_KM = 1000;

/** The last position this device published, to decide whether the next one is due. */
export interface LastPublished {
  at: Date;
  fix: GpsFix;
  state: LocationState;
  /** The order tracking it published to (null: none). */
  trackingKey: string | null;
}

export interface PublishQuestion {
  /** Null when nothing was published yet in this shift. */
  last: LastPublished | null;
  /** A reading already filtered by `publishableFixOf`. */
  fix: GpsFix;
  state: LocationState;
  /** The order tracking due now (`trackingKeyToPublish`). */
  trackingKey: string | null;
  now: Date;
}

/**
 * Whether to publish this reading (PLAN 6.1, tracking-pwa §2). With an order: every
 * `BUSY_MIN_SECONDS` if it moved `BUSY_MIN_METERS`; without one: every `HEARTBEAT_SECONDS`; and
 * always a sign of life at that pace. A change of state, or of the order tracking (setting out,
 * arriving, the next order), goes out at once. On pause, only the
 * change to `paused`. Never two writes within `MIN_PUBLISH_GAP_SECONDS` (the rules refuse them).
 */
export function shouldPublish({ last, fix, state, trackingKey, now }: PublishQuestion): boolean {
  if (last === null) return true;
  const elapsedSeconds = (now.getTime() - last.at.getTime()) / MS_PER_SECOND;
  if (elapsedSeconds < MIN_PUBLISH_GAP_SECONDS) return false;
  if (state !== last.state || trackingKey !== last.trackingKey) return true;
  if (state === 'paused') return false;
  if (elapsedSeconds >= HEARTBEAT_SECONDS) return true;
  if (state !== 'busy' || elapsedSeconds < BUSY_MIN_SECONDS) return false;
  return haversineKm(last.fix.point, fix.point) * METERS_PER_KM >= BUSY_MIN_METERS;
}
