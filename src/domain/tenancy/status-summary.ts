import { TRIAL_ENDING_DAYS } from './constants';
import { trialDaysLeft } from './status';
import type { DistributorControl } from './types';

/**
 * How the plan of a distributor stands today, for the office header. `tone` maps to a system
 * state colour; the words are chosen by the screen.
 */
export type PlanSummary =
  | { kind: 'trial'; daysLeft: number }
  | { kind: 'trialOver' }
  | { kind: 'active' }
  | { kind: 'pastDue' }
  | { kind: 'suspended' };

export function planSummaryOf(
  distributor: Pick<DistributorControl, 'status' | 'trialEndsAt'>,
  now: Date,
): PlanSummary {
  if (distributor.status !== 'trial') return { kind: distributor.status };
  const daysLeft = trialDaysLeft(distributor, now);
  return daysLeft > 0 ? { kind: 'trial', daysLeft } : { kind: 'trialOver' };
}

/**
 * What the office must be told about its plan before or after it turns read-only (PLAN 9.3a).
 * `daysLeft` goes from 1 to `TRIAL_ENDING_DAYS`; `endsAt` is the instant the trial ends.
 */
export type PlanNotice =
  | { kind: 'trialEnding'; daysLeft: number; endsAt: Date }
  | { kind: 'trialOver' }
  | { kind: 'pastDue' };

/**
 * The notice that applies now, or null. A suspension is not one: it is a decision of the
 * platform with a message of its own (`isSuspendedByPlatform`).
 */
export function planNoticeOf(
  distributor: Pick<DistributorControl, 'status' | 'trialEndsAt'>,
  now: Date,
): PlanNotice | null {
  const summary = planSummaryOf(distributor, now);
  if (summary.kind === 'trialOver' || summary.kind === 'pastDue') return { kind: summary.kind };
  if (summary.kind !== 'trial' || summary.daysLeft > TRIAL_ENDING_DAYS) return null;
  return { kind: 'trialEnding', daysLeft: summary.daysLeft, endsAt: distributor.trialEndsAt };
}
