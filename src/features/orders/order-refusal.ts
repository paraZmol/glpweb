import { OrderNotCreatedError } from '../../domain/orders/errors';
import { describeOrderError } from './order-messages';
import { REFUSALS } from './order-copy';

export interface RefusalContext {
  name: string;
  maxCylinders: number;
}

/**
 * What the order form says when the order was not created: the four cases of
 * docs/legal/avisos-pedidos.md §1 in its own words, anything else as the shared messages say it.
 */
export function describeOrderRefusal(error: unknown, { name, maxCylinders }: RefusalContext) {
  if (error instanceof OrderNotCreatedError) {
    switch (error.reason) {
      case 'aliveOrderExists':
        return REFUSALS.aliveOrder(name);
      case 'outOfCoverage':
        return REFUSALS.outOfCoverage(name);
      case 'tooManyCylinders':
        return REFUSALS.tooManyCylinders(name, maxCylinders);
      case 'notAcceptingOrders':
        return REFUSALS.notAccepting(name);
      default:
        break;
    }
  }
  return describeOrderError(error);
}

/** Whether the person already has an order in progress there: the screen then offers to see it. */
export function isAliveOrderRefusal(error: unknown): boolean {
  return error instanceof OrderNotCreatedError && error.reason === 'aliveOrderExists';
}
