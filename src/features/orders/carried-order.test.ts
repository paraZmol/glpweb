import { describe, expect, it } from 'vitest';
import { type CarriedState, trackCarried } from './carried-order';

const NONE: CarriedState = { seen: null, vanished: null };

describe('trackCarried (the order in hand that disappears)', () => {
  it('remembers the order in hand', () => {
    expect(trackCarried(NONE, ['o1'])).toEqual({ seen: 'o1', vanished: null });
  });

  it('says which order vanished when the query comes back empty', () => {
    expect(trackCarried({ seen: 'o1', vanished: null }, [])).toEqual({
      seen: null,
      vanished: 'o1',
    });
  });

  it('keeps the vanished order until the driver goes back', () => {
    const gone = { seen: null, vanished: 'o1' };
    expect(trackCarried(gone, [])).toBe(gone);
  });

  it('forgets a vanished order when another one is taken', () => {
    expect(trackCarried({ seen: null, vanished: 'o1' }, ['o2'])).toEqual({
      seen: 'o2',
      vanished: null,
    });
  });

  it('does nothing while nothing was in hand', () => {
    expect(trackCarried(NONE, [])).toBe(NONE);
  });
});
