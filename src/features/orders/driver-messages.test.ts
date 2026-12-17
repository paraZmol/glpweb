import { describe, expect, it } from 'vitest';
import { OrderAlreadyTakenError, OrderTransitionError } from '../../domain/orders/errors';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import {
  describeDeliveryError,
  describeDriverOrderError,
  isDeliveryWaitError,
  isStalePendingError,
} from './driver-messages';

describe('describeDriverOrderError', () => {
  it('tells the loser of a race that somebody else was faster', () => {
    expect(describeDriverOrderError(new OrderAlreadyTakenError())).toMatch(/Otro repartidor tomó/);
  });

  it.each([
    ['driverBusy', /Ya llevas un pedido/],
    ['driverNotOnShift', /jornada ya no está aprobada/],
    ['notEnoughStock', /No te alcanzan los balones/],
    // PLAN 5.4, avisos-pedidos §9.6: the wait is the platform's, nobody is accused.
    ['tooSoon', /^Espera un momento: la entrega se puede marcar 30 s después de llegar\.$/],
  ] as const)('speaks to the driver when %s', (reason, text) => {
    expect(describeDriverOrderError(new OrderTransitionError(reason))).toMatch(text);
  });

  it('leaves the rest to the messages of the orders', () => {
    expect(describeDriverOrderError(new OrderTransitionError('readOnly'))).toMatch(/solo lectura/);
    expect(describeDriverOrderError(new PermissionDeniedError())).not.toBe('');
  });
});

// field-tester (2026-12-16): a phone clock ahead of the server is refused "too soon".
describe('describeDeliveryError', () => {
  const tooSoon = new OrderTransitionError('tooSoon');

  it('says to wait on the first "too soon" refusal', () => {
    expect(isDeliveryWaitError(tooSoon)).toBe(true);
    expect(describeDeliveryError(tooSoon, false)).toMatch(/^Espera un momento/);
  });

  it('falls back to the generic refusal after the screen already waited again', () => {
    expect(describeDeliveryError(tooSoon, true)).toBe(
      describeDriverOrderError(new PermissionDeniedError()),
    );
  });

  it('leaves the other refusals as they are', () => {
    expect(isDeliveryWaitError(new OrderTransitionError('overLoad'))).toBe(false);
    expect(describeDeliveryError(new OrderAlreadyTakenError(), true)).toMatch(/Otro repartidor/);
  });
});

describe('isStalePendingError', () => {
  it('asks to read the list again only when the order moved on', () => {
    expect(isStalePendingError(new OrderAlreadyTakenError())).toBe(true);
    expect(isStalePendingError(new OrderTransitionError('notATransition'))).toBe(true);
    expect(isStalePendingError(new OrderTransitionError('driverBusy'))).toBe(false);
    expect(isStalePendingError(new Error('x'))).toBe(false);
  });
});
