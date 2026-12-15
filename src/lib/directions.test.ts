import { describe, expect, it } from 'vitest';
import { directionsHref, opensGeoLinks } from './directions';

const PIN = { lat: -12.0464, lng: -77.0428 };

describe('directionsHref', () => {
  it('hands the pin to the maps app of an Android phone', () => {
    expect(directionsHref(PIN, true)).toBe('geo:-12.046400,-77.042800?q=-12.046400,-77.042800');
  });

  it('keeps the Google Maps route where there is no geo link', () => {
    expect(directionsHref(PIN, false)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-12.046400,-77.042800&travelmode=driving',
    );
  });

  it.each([
    { lat: Number.NaN, lng: 0 },
    { lat: 91, lng: 0 },
    { lat: 0, lng: -181 },
    { lat: Number.POSITIVE_INFINITY, lng: 0 },
  ])('gives no link for %o', (point) => {
    expect(directionsHref(point, true)).toBeNull();
    expect(directionsHref(point, false)).toBeNull();
  });
});

describe('opensGeoLinks', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 Chrome/120 Mobile', true],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari', false],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120', false],
    ['', false],
  ])('%s → %s', (userAgent, expected) => {
    expect(opensGeoLinks(userAgent)).toBe(expected);
  });
});
