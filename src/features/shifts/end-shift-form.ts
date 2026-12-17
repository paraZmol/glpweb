import { ShiftChangeError } from '../../domain/shifts/errors';
import { endOdometerIssue } from '../../domain/shifts/lifecycle';
import { InvalidInputError } from '../../domain/tenancy/errors';
import { CARRYING_NOTICE } from './driver-shift-copy';
import { describeShiftError, describeShiftIssue } from './shift-messages';

const WHOLE_NUMBER = /^\d{1,9}$/;

export type EndOdometerRead = { ok: true; km: number } | { ok: false; error: string };

/**
 * The arrival odometer as typed, checked with the domain's rule (whole km, up to the cap, not
 * below the departure): the repository and the security rules check the same again (PLAN 5.5).
 */
export function readEndOdometer(text: string, startKm: number): EndOdometerRead {
  const typed = text.replaceAll(/\s/g, '');
  const km = WHOLE_NUMBER.test(typed) ? Number(typed) : Number.NaN;
  const issue = endOdometerIssue(km, startKm);
  if (issue)
    return { ok: false, error: describeShiftIssue({ field: 'endOdometerKm', code: issue }) };
  return { ok: true, km };
}

/** What the end-of-shift form says after a refused write: about the field, or about the form. */
export function endShiftErrorOf(error: unknown): { field?: string; form?: string } {
  if (error instanceof InvalidInputError && error.issues[0]) {
    return { field: describeShiftIssue(error.issues[0]) };
  }
  if (error instanceof ShiftChangeError && error.reason === 'carryingOrder') {
    return { form: CARRYING_NOTICE };
  }
  return { form: describeShiftError(error) };
}
