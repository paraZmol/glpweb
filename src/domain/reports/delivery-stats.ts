// Delivery times and punctuality (PLAN 8.1): from the order being made (`createdAt`) to it being
// delivered (`deliveredAt`), what the customer waited, against the minutes it was promised.
// Waits are kept as fixed-size aggregates (sum and a histogram of 5-minute bands; PLAN §11,
// 2026-12-16, security review): a stored summary has the same size whatever the day was, and the
// median comes out of the histogram, to within half a band.

const HALF = 2;
const PERCENT = 100;

/** Width of a band of the histogram. */
export const WAIT_BAND_MINUTES = 5;
/** Bands of the histogram: 0–4, 5–9, … 115–119 minutes, and the last one 120 or more. */
export const WAIT_BANDS = 25;
const LAST_BAND = WAIT_BANDS - 1;
/** What the open last band reads as (`120+`). */
const LAST_BAND_MINUTES = LAST_BAND * WAIT_BAND_MINUTES;

/** Waits of a set of deliveries, in a shape whose size never grows. */
export interface WaitTally {
  /** Sum of the whole minutes of every wait. */
  totalMinutes: number;
  /** `WAIT_BANDS` counts, one per band. */
  bands: number[];
}

export const emptyWaits = (): WaitTally => ({
  totalMinutes: 0,
  bands: Array.from({ length: WAIT_BANDS }, () => 0),
});

/** The band of a wait of `minutes` (never below 0). */
export const bandOf = (minutes: number) =>
  Math.min(Math.floor(Math.max(minutes, 0) / WAIT_BAND_MINUTES), LAST_BAND);

/** Adds one wait of `minutes` to `tally`. */
export function addWait(tally: WaitTally, minutes: number): void {
  const wait = Math.max(minutes, 0);
  tally.totalMinutes += wait;
  tally.bands[bandOf(wait)] = (tally.bands[bandOf(wait)] ?? 0) + 1;
}

/** Adds `from` into `into`. */
export function addWaits(into: WaitTally, from: WaitTally): void {
  into.totalMinutes += from.totalMinutes;
  for (let band = 0; band < WAIT_BANDS; band += 1) {
    into.bands[band] = (into.bands[band] ?? 0) + (from.bands[band] ?? 0);
  }
}

/** Figures of a set of deliveries; the times are null when there is none. */
export interface DeliveryStats {
  delivered: number;
  /** Delivered within the minutes promised. */
  onTime: number;
  /** Whole minutes, rounded. */
  averageMinutes: number | null;
  /** The middle of the band holding the median (`120` for the open last band). */
  medianMinutes: number | null;
}

/** What a wait in `band` reads as: its middle, or 120 for the last one. */
const bandMinutes = (band: number) =>
  band === LAST_BAND ? LAST_BAND_MINUTES : band * WAIT_BAND_MINUTES + WAIT_BAND_MINUTES / HALF;

/** The band of the delivery at `position` (1-based) in ascending order of waits. */
function bandAt(bands: readonly number[], position: number): number {
  let seen = 0;
  for (let band = 0; band < WAIT_BANDS; band += 1) {
    seen += bands[band] ?? 0;
    if (seen >= position) return band;
  }
  return LAST_BAND;
}

function medianOf(bands: readonly number[], count: number): number | null {
  if (count === 0) return null;
  const low = bandMinutes(bandAt(bands, Math.ceil(count / HALF)));
  const high = bandMinutes(bandAt(bands, Math.floor(count / HALF) + 1));
  return Math.round((low + high) / HALF);
}

/** Stats of the deliveries of `waits`, of which `onTime` kept the promise. */
export function deliveryStatsOf(waits: WaitTally, onTime: number): DeliveryStats {
  const delivered = waits.bands.reduce((sum, count) => sum + count, 0);
  return {
    delivered,
    onTime,
    averageMinutes: delivered === 0 ? null : Math.round(waits.totalMinutes / delivered),
    medianMinutes: medianOf(waits.bands, delivered),
  };
}

/** Share of the deliveries on time, as a whole percent; null with no delivery. */
export function onTimePercent(stats: Pick<DeliveryStats, 'delivered' | 'onTime'>): number | null {
  return stats.delivered === 0 ? null : Math.round((stats.onTime * PERCENT) / stats.delivered);
}
