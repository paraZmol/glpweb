import { describe, expect, it } from 'vitest';
import {
  calendarDaysSince,
  formatDayTime,
  formatLongDate,
  formatTime,
  relativeDayOf,
} from './format-date';

const LIMA = 'America/Lima';
// 21 nov 2026, 8:00 p. m. in Lima (UTC−5).
const NOW = new Date('2026-11-22T01:00:00Z');

describe('relativeDayOf', () => {
  it('says "hoy" for the same day where the business is', () => {
    expect(relativeDayOf(new Date('2026-11-21T23:29:00Z'), NOW, LIMA)).toBe('hoy');
  });

  it('counts the day by the business, not by UTC', () => {
    // 22 nov in UTC, still 21 nov in Lima; and 21 nov in UTC that was 20 nov in Lima.
    expect(relativeDayOf(new Date('2026-11-22T00:30:00Z'), NOW, LIMA)).toBe('hoy');
    expect(relativeDayOf(new Date('2026-11-21T04:00:00Z'), NOW, LIMA)).toBe('ayer');
  });

  it('says "ayer" for the day before and nothing for older days', () => {
    expect(relativeDayOf(new Date('2026-11-20T14:05:00Z'), NOW, LIMA)).toBe('ayer');
    expect(relativeDayOf(new Date('2026-11-20T04:59:00Z'), NOW, LIMA)).toBeNull();
  });
});

describe('calendarDaysSince', () => {
  it('counts whole days of the business, by the calendar and not by the hours', () => {
    expect(calendarDaysSince(new Date('2026-11-21T05:00:00Z'), NOW, LIMA)).toBe(0);
    expect(calendarDaysSince(new Date('2026-11-21T04:59:00Z'), NOW, LIMA)).toBe(1);
    expect(calendarDaysSince(new Date('2026-11-18T15:00:00Z'), NOW, LIMA)).toBe(3);
    // 22 nov, 3:00 a. m. in Lima: tomorrow, though only seven hours away.
    expect(calendarDaysSince(new Date('2026-11-22T08:00:00Z'), NOW, LIMA)).toBe(-1);
  });
});

describe('formatLongDate', () => {
  it('says the day in full, in the time zone of the business', () => {
    expect(formatLongDate(new Date('2026-12-25T04:00:00Z'), LIMA)).toBe('24 de diciembre de 2026');
  });
});

describe('formatTime', () => {
  it('writes the hour the way the screens do', () => {
    // Intl separates "p. m." with no-break spaces.
    expect(formatTime(new Date('2026-11-21T23:29:00Z'), LIMA)).toMatch(/^6:29\sp\.\sm\.$/);
  });

  it('keeps the hour and its "a. m." on one line: only no-break spaces', () => {
    expect(formatTime(new Date('2026-11-21T15:00:00Z'), LIMA)).toBe('10:00\u00a0a.\u00a0m.');
  });
});

describe('formatDayTime', () => {
  it('starts with "Hoy," or "Ayer," for the last two days and the date before that', () => {
    expect(formatDayTime(new Date('2026-11-21T23:29:00Z'), LIMA, NOW)).toMatch(
      /^Hoy, 6:29\sp\.\sm\.$/,
    );
    expect(formatDayTime(new Date('2026-11-20T14:05:00Z'), LIMA, NOW)).toMatch(
      /^Ayer, 9:05\sa\.\sm\.$/,
    );
    expect(formatDayTime(new Date('2026-11-10T14:05:00Z'), LIMA, NOW)).toContain('2026');
  });
});
