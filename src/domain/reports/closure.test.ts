// PLAN §11 2026-12-16: a day is stored as a summary only once its numbers stop moving.
import { describe, expect, it } from 'vitest';
import { isDayClosed } from './closure';
import { DAY } from './test-fixtures';

const NEXT_MORNING = new Date('2026-12-11T15:00:00Z');
const SAME_NIGHT = new Date('2026-12-11T04:00:00Z');

describe('isDayClosed', () => {
  it('is closed once the day is over and every order is final', () => {
    expect(
      isDayClosed(DAY, [{ status: 'delivered' }, { status: 'cancelled' }], false, NEXT_MORNING),
    ).toBe(true);
  });

  it('is closed for a day without orders', () => {
    expect(isDayClosed(DAY, [], false, NEXT_MORNING)).toBe(true);
  });

  it('is open while the day lasts in Peru', () => {
    expect(isDayClosed(DAY, [{ status: 'delivered' }], false, SAME_NIGHT)).toBe(false);
  });

  it.each(['pending', 'assigned', 'onTheWay', 'arrived'] as const)(
    'is open while an order is %s',
    (status) => {
      expect(isDayClosed(DAY, [{ status: 'delivered' }, { status }], false, NEXT_MORNING)).toBe(
        false,
      );
    },
  );

  it('is open when the cap left orders out', () => {
    expect(isDayClosed(DAY, [{ status: 'delivered' }], true, NEXT_MORNING)).toBe(false);
  });
});
