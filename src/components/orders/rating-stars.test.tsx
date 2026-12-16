import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RatingStars, starAfterKey } from './rating-stars';

// WAI-ARIA radiogroup: arrows move and pick, Home and End go to the ends, one tab stop.
describe('starAfterKey', () => {
  it('steps with the arrows and wraps at both ends', () => {
    expect(starAfterKey('ArrowRight', 2)).toBe(3);
    expect(starAfterKey('ArrowDown', 5)).toBe(1);
    expect(starAfterKey('ArrowLeft', 3)).toBe(2);
    expect(starAfterKey('ArrowUp', 1)).toBe(5);
  });

  it('starts at the first star going forward and at the last going back while none is picked', () => {
    expect(starAfterKey('ArrowRight', 0)).toBe(1);
    expect(starAfterKey('ArrowLeft', 0)).toBe(5);
  });

  it('goes to the ends with Home and End and ignores any other key', () => {
    expect(starAfterKey('Home', 4)).toBe(1);
    expect(starAfterKey('End', 2)).toBe(5);
    expect(starAfterKey('a', 2)).toBeNull();
    expect(starAfterKey('Tab', 2)).toBeNull();
  });
});

describe('the star group as a tab stop', () => {
  const stops = (value: number) =>
    [
      ...renderToStaticMarkup(<RatingStars value={value} onPick={() => {}} />).matchAll(
        /tabindex="(-?\d)"/g,
      ),
    ].map((m) => m[1]);

  it('has one stop: the first star while none is picked, the picked one after', () => {
    expect(stops(0)).toEqual(['0', '-1', '-1', '-1', '-1']);
    expect(stops(3)).toEqual(['-1', '-1', '0', '-1', '-1']);
  });
});
