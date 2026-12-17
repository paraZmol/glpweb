import { DomainError } from '../tenancy/errors';
import type { CreationRefusal } from './creation';
import type { OrderRefusal } from './guards';
import type { RatingRefusal } from './rating';

/**
 * The promotions calculation returned lines that are not the ones asked for, or prices that do
 * not follow from the catalogue. A bug, never a message for the customer: nothing is written.
 */
export class PricingMismatchError extends DomainError {
  constructor(readonly detail: string) {
    super(`The priced lines break the order contract: ${detail}`);
  }
}

/** The order cannot be created; `reason` says why (the rules refuse it the same way). */
export class OrderNotCreatedError extends DomainError {
  constructor(readonly reason: CreationRefusal) {
    super(`The order cannot be created: ${reason}`);
  }
}

/** The order cannot move to that status, by that actor, with that data. */
export class OrderTransitionError extends DomainError {
  constructor(readonly reason: OrderRefusal) {
    super(`The order cannot change status: ${reason}`);
  }
}

/**
 * Another driver accepted the order first, or the office changed it meanwhile: the transaction
 * found another status than the one it started from (glp-domain §6.1).
 */
export class OrderAlreadyTakenError extends DomainError {
  constructor() {
    super('The order is no longer pending');
  }
}

/**
 * The order is no longer in the status the person saw (another member of the staff, or its
 * customer, changed it meanwhile): nothing was written; read it again.
 */
export class OrderChangedError extends DomainError {
  constructor() {
    super('The order changed since it was read');
  }
}

export class OrderNotRatedError extends DomainError {
  constructor(readonly reason: RatingRefusal) {
    super(`The order cannot be rated: ${reason}`);
  }
}

/**
 * The total of the order, priced again inside its transaction, is not the one the person saw: a
 * price changed, or a promotion ended, ran out or was switched off meanwhile (PLAN 4.2). Nothing
 * was written; the screen shows the new total before anything is sent.
 */
export class PricesChangedError extends DomainError {
  constructor(
    readonly shownTotalCents: number,
    readonly totalCents: number,
  ) {
    super(`The total changed from ${shownTotalCents} to ${totalCents}`);
  }
}

/**
 * Too many orders were being written at the same moment over the same document (a promotion that
 * many take at once): the order kept being run again and gave up (PLAN §11, 2026-12-17). Nothing
 * was written and nothing is wrong with it: sending it again in a few seconds works.
 */
export class OrderRushError extends DomainError {
  constructor(options?: ErrorOptions) {
    super('Too many orders at the same moment: nothing was written', options);
  }
}
