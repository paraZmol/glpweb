import { describe, expect, it } from 'vitest';
import { OrderNotCreatedError } from '../../domain/orders/errors';
import { OfflineError } from '../../domain/tenancy/errors';
import { describeOrderRefusal, isAliveOrderRefusal } from './order-refusal';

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

  it('leaves the other refusals and errors to the shared messages', () => {
    expect(describeOrderRefusal(new OrderNotCreatedError('productOff'), CONTEXT)).toBe(
      'Uno de los productos ya no está a la venta.',
    );
    expect(describeOrderRefusal(new OfflineError(), CONTEXT)).toMatch(/conexión/i);
  });

  it('knows the refusal that means an order is already in progress', () => {
    expect(isAliveOrderRefusal(new OrderNotCreatedError('aliveOrderExists'))).toBe(true);
    expect(isAliveOrderRefusal(new OrderNotCreatedError('outOfCoverage'))).toBe(false);
    expect(isAliveOrderRefusal(new Error('x'))).toBe(false);
  });
});
