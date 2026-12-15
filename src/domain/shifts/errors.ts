import { DomainError } from '../tenancy/errors';
import type { ApprovalRefusal, DecisionRefusal } from './decision';
import type { OpeningRefusal } from './opening';

/** The shift cannot be opened; `reason` says why (the rules refuse it the same way). */
export class ShiftNotOpenedError extends DomainError {
  constructor(readonly reason: OpeningRefusal) {
    super(`The shift cannot be opened: ${reason}`);
  }
}

/**
 * The departure cannot be approved or rejected. With `notEnoughPlantStock`, `productIds` names
 * the products the plant lacks.
 */
export class ShiftDecisionError extends DomainError {
  constructor(
    readonly reason: ApprovalRefusal | DecisionRefusal,
    readonly productIds: readonly string[] = [],
  ) {
    super(`The shift cannot be decided: ${reason}`);
  }
}

/** No such shift in that distributor (or not one the caller may read). */
export class ShiftNotFoundError extends DomainError {
  constructor() {
    super('No such shift');
  }
}
