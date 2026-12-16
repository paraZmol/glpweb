import { describe, expect, it } from 'vitest';
import { OrderAlreadyTakenError, OrderTransitionError } from '../../domain/orders/errors';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeDriverOrderError, isStalePendingError } from './driver-messages';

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

describe('isStalePendingError', () => {
  it('asks to read the list again only when the order moved on', () => {
    expect(isStalePendingError(new OrderAlreadyTakenError())).toBe(true);
    expect(isStalePendingError(new OrderTransitionError('notATransition'))).toBe(true);
    expect(isStalePendingError(new OrderTransitionError('driverBusy'))).toBe(false);
    expect(isStalePendingError(new Error('x'))).toBe(false);
  });
});
