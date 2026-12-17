import { DomainError } from '../tenancy/errors';
import type { ApprovalRefusal, DecisionRefusal } from './decision';
import type { ClosingRefusal, PauseRefusal } from './lifecycle';
import type { OpeningRefusal } from './opening';
import type { SettlementRefusal } from './settlement';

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

/** The shift cannot be paused, resumed or brought back to be settled (PLAN 5.3, 5.5). */
export class ShiftChangeError extends DomainError {
  constructor(readonly reason: PauseRefusal | ClosingRefusal) {
    super(`The shift cannot change: ${reason}`);
  }
}

/**
 * The shift cannot be settled (PLAN 5.5). With `ordersChanged`, the delivered orders read do not
 * add up to the shift's counter (one was delivered while they were read): read them again.
 */
export class ShiftSettlementError extends DomainError {
  constructor(readonly reason: SettlementRefusal | 'ordersChanged') {
    super(`The shift cannot be settled: ${reason}`);
  }
}
