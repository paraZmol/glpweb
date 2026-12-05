import { describe, expect, it } from 'vitest';
import { directionsHref } from './directions';

describe('directionsHref', () => {
  it('builds the route to the pin from its two numbers', () => {
    expect(directionsHref({ lat: -12.0464, lng: -77.0428 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-12.046400,-77.042800&travelmode=driving',
    );
  });

  it.each([
    { lat: Number.NaN, lng: 0 },
    { lat: 91, lng: 0 },
    { lat: 0, lng: -181 },
    { lat: Number.POSITIVE_INFINITY, lng: 0 },
  ])('gives no link for %o', (point) => {
    expect(directionsHref(point)).toBeNull();
  });
});
