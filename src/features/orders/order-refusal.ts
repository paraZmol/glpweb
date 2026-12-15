import { OrderNotCreatedError } from '../../domain/orders/errors';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeOrderError } from './order-messages';
import { REFUSALS } from './order-copy';

export interface RefusalContext {
  name: string;
  maxCylinders: number;
}

/**
 * What the order form says when the order was not created: the five cases of
 * docs/legal/avisos-pedidos.md §1 in its own words, anything else as the shared messages say it.
 * A refusal of the rules never reads "no tienes permiso": it may be a block of the distributor
 * (PLAN 4.4), which the account is not told about.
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
  if (error instanceof PermissionDeniedError) return REFUSALS.notSent(name);
  return describeOrderError(error);
}

/** Whether the rules refused it without a reason to tell: the way out is the phone. */
export function isNotSentRefusal(error: unknown): boolean {
  return error instanceof PermissionDeniedError;
}

/** Whether the person already has an order in progress there: the screen then offers to see it. */
export function isAliveOrderRefusal(error: unknown): boolean {
  return error instanceof OrderNotCreatedError && error.reason === 'aliveOrderExists';
}
