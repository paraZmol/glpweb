import { MAX_SUMMARY_DRIVERS } from './constants';
import { WAIT_BANDS } from './delivery-stats';
import type { DriverOperation } from './operations';

// How the drivers of a stored day operation are written (PLAN §11, 2026-12-16, security review):
// one text, `uid:delivered,units,onTime,totalMinutes,band0,…,band24;` per driver, so the rules can
// check every character with one pattern and cap its length. A map of maps could not be checked
// value by value, and could grow to the size limit of a document.

/** Same pattern as isDriversText() in firebase/firestore.rules. */
export const DRIVERS_TEXT_PATTERN = new RegExp(
  `^(?:[A-Za-z0-9_-]{1,128}:[0-9]{1,9}(?:,[0-9]{1,9}){${WAIT_BANDS + 3}};)*$`,
);
/** Longest text: 100 drivers of the longest uid and the largest numbers. */
export const MAX_DRIVERS_TEXT_LENGTH = 45_000;

const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_FIGURE = 999_999_999;
const FIGURES_BEFORE_BANDS = 4;

const isFigure = (value: number) =>
  Number.isSafeInteger(value) && value >= 0 && value <= MAX_FIGURE;

const figuresOf = (driver: DriverOperation) => [
  driver.delivered,
  driver.units,
  driver.onTime,
  driver.totalMinutes,
  ...Array.from({ length: WAIT_BANDS }, (_, band) => driver.bands[band] ?? 0),
];

/**
 * The text of `drivers`, or null when it cannot be written: more than `MAX_SUMMARY_DRIVERS`, a
 * uid outside letters, digits, `-` and `_`, or a figure out of range. A day that cannot be
 * written is simply not stored (computed again on the next opening).
 */
export function encodeDrivers(drivers: Readonly<Record<string, DriverOperation>>): string | null {
  const entries = Object.entries(drivers).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length > MAX_SUMMARY_DRIVERS) return null;
  let text = '';
  for (const [uid, driver] of entries) {
    const figures = figuresOf(driver);
    if (!UID_PATTERN.test(uid) || !figures.every(isFigure)) return null;
    text += `${uid}:${figures.join(',')};`;
  }
  return text.length <= MAX_DRIVERS_TEXT_LENGTH ? text : null;
}

/**
 * The drivers of a stored text; a text that does not match the pattern reads as none. The rules
 * check the characters, not the meaning (rules-breaker, phase 8): at most `MAX_SUMMARY_DRIVERS`
 * are read, a repeated uid keeps its first entry, and a uid every object already has
 * (`constructor`, `__proto__`…) is skipped, so merging the days never lands on an inherited one.
 */
export function decodeDrivers(text: unknown): Record<string, DriverOperation> {
  if (typeof text !== 'string' || !DRIVERS_TEXT_PATTERN.test(text)) return {};
  const drivers: Record<string, DriverOperation> = {};
  let read = 0;
  for (const entry of text.split(';')) {
    if (read === MAX_SUMMARY_DRIVERS) break;
    const [uid = '', list = ''] = entry.split(':');
    if (uid === '' || uid in drivers) continue;
    read += 1;
    const figures = list.split(',').map(Number);
    const [delivered = 0, units = 0, onTime = 0, totalMinutes = 0] = figures;
    drivers[uid] = {
      delivered,
      units,
      onTime,
      totalMinutes,
      bands: figures.slice(FIGURES_BEFORE_BANDS),
    };
  }
  return drivers;
}
