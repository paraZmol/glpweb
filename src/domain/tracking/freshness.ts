import { STALE_AFTER_SECONDS } from './constants';

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

export type Freshness =
  | { kind: 'live' }
  /** "Sin señal desde hace X min": `minutes` is whole minutes since the last position. */
  | { kind: 'stale'; since: Date; minutes: number };

/**
 * Whether a position may be shown as current (PLAN 6.5, tracking-pwa §3): written within
 * `STALE_AFTER_SECONDS` by a device still connected. `now` must be the server's time as this
 * device estimates it (the position carries the server's clock): a device clock that runs ahead
 * would otherwise mark every position stale. A position from the future counts as just written.
 */
export function freshnessOf(position: { at: Date; online: boolean }, now: Date): Freshness {
  const ageMs = Math.max(0, now.getTime() - position.at.getTime());
  if (position.online && ageMs <= STALE_AFTER_SECONDS * MS_PER_SECOND) return { kind: 'live' };
  const minutes = Math.floor(ageMs / MS_PER_SECOND / SECONDS_PER_MINUTE);
  return { kind: 'stale', since: position.at, minutes };
}
