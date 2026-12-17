import { describe, expect, it } from 'vitest';
import { OrderNotCreatedError, OrderRushError } from '../../domain/orders/errors';
import { OfflineError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeOrderRefusal, isAliveOrderRefusal, isNotSentRefusal } from './order-refusal';

const CONTEXT = { name: 'Gas Demo Norte', maxCylinders: 3 };

describe('describeOrderRefusal', () => {
  it('uses the words of the order notices for the four cases they cover', () => {
    const say = (reason: ConstructorParameters<typeof OrderNotCreatedError>[0]) =>
      describeOrderRefusal(new OrderNotCreatedError(reason), CONTEXT);
    expect(say('aliveOrderExists')).toBe(
      'Ya tienes un pedido en curso con Gas Demo Norte. Podrás hacer otro cuando se entregue o se cancele.',
    );
    expect(say('outOfCoverage')).toBe('Gas Demo Norte no llega hasta esta dirección.');
    expect(say('tooManyCylinders')).toBe('Gas Demo Norte atiende hasta 3 balones por pedido.');
    expect(say('notAcceptingOrders')).toBe('Gas Demo Norte no está recibiendo pedidos ahora.');
  });

  // PLAN 4.4: a blocked account is refused by the rules and is not told why.
  it('says only that the order could not be sent when the rules refuse it', () => {
    const said = describeOrderRefusal(new PermissionDeniedError(), CONTEXT);
    expect(said).toBe(
      'No pudimos enviar tu pedido a Gas Demo Norte. Si vuelve a pasar, pídelo por teléfono a la distribuidora.',
    );
    expect(said).not.toMatch(/permiso|bloque/i);
  });

  it('leaves the other refusals and errors to the shared messages', () => {
    expect(describeOrderRefusal(new OrderNotCreatedError('productOff'), CONTEXT)).toBe(
      'Uno de los productos ya no está a la venta.',
    );
    expect(describeOrderRefusal(new OfflineError(), CONTEXT)).toMatch(/conexión/i);
  });

  it('offers the phone only when the rules refused without a reason to tell', () => {
    expect(isNotSentRefusal(new PermissionDeniedError())).toBe(true);
    expect(isNotSentRefusal(new OfflineError())).toBe(false);
    expect(isNotSentRefusal(new OrderRushError())).toBe(false);
  });

  it('knows the refusal that means an order is already in progress', () => {
    expect(isAliveOrderRefusal(new OrderNotCreatedError('aliveOrderExists'))).toBe(true);
    expect(isAliveOrderRefusal(new OrderNotCreatedError('outOfCoverage'))).toBe(false);
    expect(isAliveOrderRefusal(new Error('x'))).toBe(false);
  });
});
