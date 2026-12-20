import { describe, expect, it } from 'vitest';
import type { Order } from '../../domain/orders/order';
import { OfflineError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { type CarriedState, isLostOrder, trackCarried } from './carried-order';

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

describe('isLostOrder (why the order in hand left)', () => {
  const read = (status: Order['status'], driverUid: string | null) => ({
    status: 'ready' as const,
    data: { status, driverUid } as Order,
  });

  it('is lost when the central cancelled it or gave it away', () => {
    expect(isLostOrder(read('cancelled', 'me'), 'me')).toBe(true);
    expect(isLostOrder(read('assigned', 'other'), 'me')).toBe(true);
    expect(isLostOrder({ status: 'error', error: new PermissionDeniedError() }, 'me')).toBe(true);
  });

  it('is not lost when the driver delivered it', () => {
    expect(isLostOrder(read('delivered', 'me'), 'me')).toBe(false);
  });

  it('is not known while it is read or when there is no network', () => {
    expect(isLostOrder({ status: 'loading' }, 'me')).toBe(false);
    expect(isLostOrder({ status: 'error', error: new OfflineError() }, 'me')).toBe(false);
  });
});
