import type { OrderOrigin } from '../../domain/orders/order';
import { lastDays, type ReportRange } from '../../domain/reports/range';
import type { ReportDay } from '../../domain/reports/report-day';

// How the report screens say their figures (PLAN 8.1; ui-system §4: "12 min", "83 %", "4,3").

/** The ranges offered with one tap; "Otras fechas" opens two date fields. */
export const RANGE_PRESETS = [
  { id: 'today', label: 'Hoy', days: 1 },
  { id: 'week', label: '7 días', days: 7 },
  { id: 'month', label: '30 días', days: 30 },
] as const;

export type RangePresetId = (typeof RANGE_PRESETS)[number]['id'];
export type RangeChoice = RangePresetId | 'custom';

export const CUSTOM_RANGE_LABEL = 'Otras fechas';

export function presetRange(id: RangePresetId, now: Date): ReportRange {
  const preset = RANGE_PRESETS.find((candidate) => candidate.id === id) ?? RANGE_PRESETS[0];
  return lastDays(preset.days, now);
}

export const ORIGIN_LABELS: Record<OrderOrigin, string> = {
  app: 'Por la app',
  phone: 'Por teléfono',
};

const LOCALE = 'es-PE';
/** Noon UTC of a day is that same calendar day anywhere in the Americas. */
const NOON = 'T12:00:00Z';

// Building an Intl formatter is the slow part (tens of ms on a modest phone): one of each kind,
// made the first time it is needed and reused by every label after it.
const dayFormats = new Map<boolean, Intl.DateTimeFormat>();

function dayFormat(withYear: boolean): Intl.DateTimeFormat {
  let format = dayFormats.get(withYear);
  if (!format) {
    format = new Intl.DateTimeFormat(LOCALE, {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
    dayFormats.set(withYear, format);
  }
  return format;
}

const dayParts = (day: ReportDay, withYear: boolean) =>
  dayFormat(withYear).format(new Date(`${day}${NOON}`));

/** "16 dic 2026" or "del 10 dic al 16 dic 2026" (the year once when both share it). */
export function rangeLabel(range: ReportRange): string {
  if (range.from === range.to) return dayParts(range.to, true);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `del ${dayParts(range.from, !sameYear)} al ${dayParts(range.to, true)}`;
}

/** The dash of a figure without data ("sin dato" to a screen reader), never a zero. */
export const NO_VALUE = '—';

/** "24 min", or a dash when there is no delivery to time. */
export const minutesLabel = (minutes: number | null) =>
  minutes === null ? NO_VALUE : `${minutes} min`;

/** "83 %", or a dash with no delivery. */
export const percentLabel = (percent: number | null) =>
  percent === null ? NO_VALUE : `${percent} %`;

/** "4,3" with a comma, as Peru writes decimals outside money. */
export const scoreLabel = (score: number) => score.toFixed(1).replace('.', ',');

/** "1 pedido", "3 pedidos". */
export const countLabel = (count: number, one: string, many: string) =>
  `${count.toLocaleString(LOCALE)} ${count === 1 ? one : many}`;

/** Share of `part` in `whole` from 0 to 1, for the length of a bar. */
export const shareOf = (part: number, whole: number) => (whole <= 0 ? 0 : part / whole);
