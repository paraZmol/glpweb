import { describe, expect, it } from 'vitest';
import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderNotCreatedError,
  OrderNotRatedError,
  OrderRushError,
  OrderTransitionError,
} from '../../domain/orders/errors';
import { CANCEL_REASONS } from '../../domain/orders/reasons';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { CANCEL_REASON_LABELS, describeOrderError } from './order-messages';

describe('describeOrderError', () => {
  it('says why an order was not created, in the words of the screen', () => {
    expect(describeOrderError(new OrderNotCreatedError('aliveOrderExists'))).toBe(
      'Ya tienes un pedido en curso con esta distribuidora. Espera a que llegue o cancélalo.',
    );
    expect(describeOrderError(new OrderNotCreatedError('tooManyLines'))).toBe(
      'Un pedido admite hasta 6 productos distintos.',
    );
  });

  it('says why a change of status was refused', () => {
    expect(describeOrderError(new OrderTransitionError('paymentRequired'))).toBe(
      'Registra cómo pagó el cliente.',
    );
    expect(describeOrderError(new OrderTransitionError('noteRequired'))).toMatch(/hasta 200/);
  });

  it('tells a race apart from a refusal', () => {
    expect(describeOrderError(new OrderAlreadyTakenError())).toMatch(/antes/);
    expect(describeOrderError(new OrderChangedError())).toMatch(/cambió/);
  });

  // PLAN §11, 2026-12-17: too many orders at once over the same promotion is not a refusal.
  it('says to send again in a moment when too many orders came at once', () => {
    const said = describeOrderError(new OrderRushError());
    expect(said).toMatch(/Vuelve a intentarlo en unos segundos/);
    expect(said).not.toMatch(/permiso|teléfono/i);
  });

  it('says why a rating was refused, and falls back to the general messages', () => {
    expect(describeOrderError(new OrderNotRatedError('alreadyRated'))).toBe(
      'Ya calificaste esta entrega.',
    );
    expect(describeOrderError(new PermissionDeniedError())).toMatch(/permiso/);
  });
});

describe('CANCEL_REASON_LABELS', () => {
  it('names every reason, "Sin balón vacío" as marketing asked', () => {
    expect(Object.keys(CANCEL_REASON_LABELS)).toEqual([...CANCEL_REASONS]);
    expect(CANCEL_REASON_LABELS.noEmptyCylinder).toBe('Sin balón vacío');
  });
});
