import type { Helper } from '../../domain/staff/helper';
import { startOdometerIssue } from '../../domain/shifts/lifecycle';
import { prepareShiftOpening, type ShiftOpeningInput } from '../../domain/shifts/opening';
import { InvalidInputError } from '../../domain/tenancy/errors';
import type { Vehicle } from '../../domain/vehicles/vehicle';
import {
  describeShiftError,
  describeOdometerIssue,
  describeShiftIssue,
  startBelowLastMessage,
} from './shift-messages';

/** The opening of a shift as the driver fills it in: text where a person types. */
export interface ShiftForm {
  vehicleId: string | null;
  helperId: string | null;
  /** Full cylinders by product id, as typed; empty is zero. */
  load: Readonly<Record<string, string>>;
  odometer: string;
}

export type ShiftFormField = 'vehicleId' | 'helperId' | 'load' | 'startOdometerKm';
export type ShiftFormErrors = Partial<Record<ShiftFormField | 'form', string>>;

export const emptyShiftForm = (): ShiftForm => ({
  vehicleId: null,
  helperId: null,
  load: {},
  odometer: '',
});

export type ReadShiftForm =
  { ok: true; input: ShiftOpeningInput } | { ok: false; errors: ShiftFormErrors };

const WHOLE_NUMBER = /^\d{1,9}$/;

/** A whole number typed in a box; empty is `empty`, anything else that is not one is NaN. */
function wholeNumber(text: string, empty: number): number {
  const typed = text.trim();
  if (typed === '') return empty;
  return WHOLE_NUMBER.test(typed) ? Number(typed) : Number.NaN;
}

/**
 * Checks the form with the rules of the domain, against the vehicles and helpers on screen and
 * the vehicle's last settled arrival (`lastKm`, null when none or not read): the repository
 * checks again against the ones it reads in its transaction (PLAN 5.1).
 */
export function readShiftForm(
  form: ShiftForm,
  fleet: { vehicles: readonly Vehicle[]; helpers: readonly Helper[] },
  lastKm: number | null = null,
): ReadShiftForm {
  const input: ShiftOpeningInput = {
    vehicleId: form.vehicleId ?? '',
    helperId: form.helperId,
    load: Object.fromEntries(
      Object.entries(form.load).map(([productId, text]) => [productId, wholeNumber(text, 0)]),
    ),
    startOdometerKm: wholeNumber(form.odometer, Number.NaN),
  };
  const prepared = prepareShiftOpening(input, fleet);
  if (prepared.ok && startOdometerIssue(input.startOdometerKm, lastKm)) {
    return { ok: false, errors: { startOdometerKm: startBelowLastMessage(lastKm) } };
  }
  if (prepared.ok) return { ok: true, input };
  const errors = Object.fromEntries(
    prepared.issues.map((issue) => [issue.field, describeShiftIssue(issue)]),
  );
  return { ok: false, errors };
}

/**
 * What a rejected write says: each field its own message (a departure below the vehicle's last
 * arrival names that km when known), anything else as one for the form.
 */
export function shiftFormErrorsOf(error: unknown, lastKm: number | null = null): ShiftFormErrors {
  if (error instanceof InvalidInputError) {
    return Object.fromEntries(
      error.issues.map(({ field, code }) => [
        field,
        field === 'startOdometerKm'
          ? describeOdometerIssue({ field, code }, lastKm)
          : describeShiftIssue({ field, code }),
      ]),
    );
  }
  return { form: describeShiftError(error) };
}

/** Cylinders in the form, to compare with what the vehicle carries. */
export function typedCylinders(load: ShiftForm['load']): number {
  return Object.values(load).reduce((sum, text) => {
    const count = wholeNumber(text, 0);
    return sum + (Number.isNaN(count) ? 0 : count);
  }, 0);
}

/** Products the driver has put at least one cylinder of. */
export function typedProducts(load: ShiftForm['load']): number {
  return Object.values(load).filter((text) => wholeNumber(text, 0) > 0).length;
}
