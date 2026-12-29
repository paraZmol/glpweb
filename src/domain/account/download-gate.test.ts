// PLAN 10.2b-a — the guard of the free quota on «Descargar mis datos» (provisional decisions).
import { describe, expect, it } from 'vitest';
import { downloadGate } from './download-gate';

const TODAY = '2026-12-29';
const YESTERDAY = '2026-12-28';
const BOTH = { oncePerDay: true, reusesFile: true };

describe('downloadGate', () => {
  it('reads on the first download of the day', () => {
    expect(downloadGate({ today: TODAY, lastDownloadDay: null, preparedDay: null }, BOTH)).toBe(
      'read',
    );
  });

  it('reads again the day after the last download', () => {
    const input = { today: TODAY, lastDownloadDay: YESTERDAY, preparedDay: null };

    expect(downloadGate(input, BOTH)).toBe('read');
  });

  it('saves again the file prepared today in this visit, without reading', () => {
    const input = { today: TODAY, lastDownloadDay: TODAY, preparedDay: TODAY };

    expect(downloadGate(input, BOTH)).toBe('reuse');
  });

  it('reads nothing once the account downloaded today on this device', () => {
    const input = { today: TODAY, lastDownloadDay: TODAY, preparedDay: null };

    expect(downloadGate(input, BOTH)).toBe('alreadyToday');
  });

  it('does not save again a file prepared yesterday: it reads a new one', () => {
    const input = { today: TODAY, lastDownloadDay: YESTERDAY, preparedDay: YESTERDAY };

    expect(downloadGate(input, BOTH)).toBe('read');
  });

  it('reads every time with both guards off', () => {
    const input = { today: TODAY, lastDownloadDay: TODAY, preparedDay: TODAY };

    expect(downloadGate(input, { oncePerDay: false, reusesFile: false })).toBe('read');
  });

  it('refuses instead of reusing when only the daily guard is on', () => {
    const input = { today: TODAY, lastDownloadDay: TODAY, preparedDay: TODAY };

    expect(downloadGate(input, { oncePerDay: true, reusesFile: false })).toBe('alreadyToday');
  });

  it('uses the provisional decisions by default: both guards on', () => {
    expect(downloadGate({ today: TODAY, lastDownloadDay: TODAY, preparedDay: null })).toBe(
      'alreadyToday',
    );
  });
});
