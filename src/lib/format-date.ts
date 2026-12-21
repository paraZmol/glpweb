const LOCALE = 'es-PE';
const NBSP = '\u00a0';
const HOUR_PERIOD = /(\d)\s([ap]\.)\s(m\.)/g;

// Building an Intl formatter costs far more than using one (tens of ms on a modest phone, and a
// list formats many dates): one per kind and time zone, kept for the life of the page.
const formats = new Map<string, Intl.DateTimeFormat>();

function cachedFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions & { timeZone: string },
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    formats.set(key, format);
  }
  return format;
}

/** "10:00 a. m." never breaks across two lines: whatever spaces Intl gave, they become no-break. */
function keepHourTogether(text: string): string {
  return text.replace(HOUR_PERIOD, `$1${NBSP}$2${NBSP}$3`);
}

/** "11 oct 2026, 3:30 p. m.", in the time zone of the reader's business. */
export function formatDateTime(date: Date, timeZone: string): string {
  const text = cachedFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).format(date);
  return keepHourTogether(text);
}

/** "11 oct 2026". */
export function formatDate(date: Date, timeZone: string): string {
  return cachedFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date);
}

/** "24 de diciembre de 2026": a day said in full, for a sentence. */
export function formatLongDate(date: Date, timeZone: string): string {
  return cachedFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(date);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** "6:29 p. m.". */
export function formatTime(date: Date, timeZone: string): string {
  const text = cachedFormat(LOCALE, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).format(date);
  return keepHourTogether(text);
}

/** The calendar day of `date` where the business is, as `YYYY-MM-DD`. */
function dayKeyOf(date: Date, timeZone: string): string {
  return cachedFormat('en-CA', { timeZone }).format(date);
}

/**
 * Calendar days of the business from the day of `date` to the day of `now`: 0 the same day,
 * 1 when `date` was yesterday, -1 when it is tomorrow. Hours do not count, only the day.
 */
export function calendarDaysSince(date: Date, now: Date, timeZone: string): number {
  const from = Date.parse(dayKeyOf(date, timeZone));
  const to = Date.parse(dayKeyOf(now, timeZone));
  return Math.round((to - from) / MS_PER_DAY);
}

/** "hoy" or "ayer" when `date` falls on that day of the business on `now`; null before. */
export function relativeDayOf(date: Date, now: Date, timeZone: string): 'hoy' | 'ayer' | null {
  const day = dayKeyOf(date, timeZone);
  if (day === dayKeyOf(now, timeZone)) return 'hoy';
  if (day === dayKeyOf(new Date(now.getTime() - MS_PER_DAY), timeZone)) return 'ayer';
  return null;
}

/**
 * "Hoy, 11:13 a. m." and "Ayer, 6:29 p. m." for the last two days of the business; the full
 * date and hour ("11 oct 2026, 3:30 p. m.") before that. `now` is only for tests.
 */
export function formatDayTime(date: Date, timeZone: string, now: Date = new Date()): string {
  const day = relativeDayOf(date, now, timeZone);
  if (day === null) return formatDateTime(date, timeZone);
  return `${day === 'hoy' ? 'Hoy' : 'Ayer'}, ${formatTime(date, timeZone)}`;
}
