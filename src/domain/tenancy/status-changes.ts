import { StatusChangeRefusedError } from './errors';
import { statusAfterReactivation } from './listing';
import type { DistributorControl, DistributorStatus } from './types';

/**
 * What a platform admin does to the plan of a distributor, besides suspending it:
 * - `activate`: it paid. From a trial, running or over, or from a pending payment;
 * - `markPastDue`: a payment is pending, so it turns read-only;
 * - `reactivate`: lifts a suspension, and nothing else.
 */
export type StatusChange = 'activate' | 'markPastDue' | 'reactivate';

/** No status allows two changes that do the same: each one has starting points of its own. */
const STARTS_FROM: Record<StatusChange, readonly DistributorStatus[]> = {
  activate: ['trial', 'pastDue'],
  markPastDue: ['active'],
  reactivate: ['suspended'],
};

export function canChangeStatus(change: StatusChange, status: DistributorStatus): boolean {
  return STARTS_FROM[change].includes(status);
}

/**
 * The status a change leads to, judged on the control document as it is stored. Throws
 * `StatusChangeRefusedError` when the change no longer applies, so that a decision taken on an
 * old screen never undoes another one (activating must not lift a suspension).
 */
export function statusAfterChange(
  change: StatusChange,
  control: Pick<DistributorControl, 'status' | 'trialEndsAt'>,
  now: Date,
): DistributorStatus {
  if (!canChangeStatus(change, control.status)) throw new StatusChangeRefusedError(control.status);
  if (change === 'reactivate') return statusAfterReactivation(control, now);
  return change === 'activate' ? 'active' : 'pastDue';
}
