import { endOdometerIssue, settledStartOdometerIssue } from '../../domain/shifts/lifecycle';
import type { ShiftSettlement } from '../../domain/shifts/settlement';
import type { Shift } from '../../domain/shifts/shift';
import type { FieldIssueCode } from '../../domain/tenancy/field-checks';
import { describeOdometerIssue } from './shift-messages';

// The odometers of the owner's settlement (PLAN §11, 2026-12-15 and 2026-12-16): prefilled with
// what the driver declared, corrected only when one is wrong (a false arrival or departure would
// otherwise stay on the vehicle for good). The repository and the rules judge them again.

/** Both odometers as typed. */
export interface OdometerDraft {
  startKm: string;
  endKm: string;
}

/** What `settleShift` sends: only the odometers the owner changed. */
export interface OdometerChanges {
  startOdometerKm?: number;
  endOdometerKm?: number;
}

export interface OdometerReading {
  startKm: number | null;
  endKm: number | null;
  startError?: string;
  endError?: string;
  /** Typed differently from what the shift holds. */
  isStartChanged: boolean;
  isEndChanged: boolean;
  /** Kilometres of the trip, once both are right. */
  runKm: number | null;
  isValid: boolean;
  changes: OdometerChanges;
}

type Declared = Pick<Shift, 'startOdometerKm' | 'endOdometerKm'>;

/** The form starts with what the driver declared (the arrival is blank if there is none). */
export function odometerDraftOf(shift: Declared): OdometerDraft {
  return {
    startKm: String(shift.startOdometerKm),
    endKm: shift.endOdometerKm === null ? '' : String(shift.endOdometerKm),
  };
}

const WHOLE_KM = /^\d{1,9}$/;

/** Whole km as typed (spaces ignored), or null. */
export function parseKm(text: string): number | null {
  const typed = text.replaceAll(/\s/g, '');
  return WHOLE_KM.test(typed) ? Number(typed) : null;
}

function issueOf(text: string, km: number | null): FieldIssueCode | null {
  if (km !== null) return null;
  return text.trim() === '' ? 'required' : 'invalid';
}

/** What is wrong with each odometer; the arrival is judged once the departure is right. */
function issuesOf(
  draft: OdometerDraft,
  km: { startKm: number | null; endKm: number | null },
  declared: { shift: Declared; lastKm: number | null },
) {
  const { startKm, endKm } = km;
  const startIssue =
    issueOf(draft.startKm, startKm) ??
    settledStartOdometerIssue({
      startKm: startKm ?? 0,
      declaredStartKm: declared.shift.startOdometerKm,
      lastKm: declared.lastKm,
    });
  const endIssue =
    startIssue || startKm === null
      ? null
      : (issueOf(draft.endKm, endKm) ?? endOdometerIssue(endKm ?? 0, startKm));
  return { startIssue, endIssue };
}

/**
 * The odometers as typed, judged with the domain's rules: a changed departure not below the
 * vehicle's last settled arrival (`lastKm`, null when unknown or never settled), the arrival not
 * below the departure and at most `MAX_SHIFT_KM` more.
 */
export function readOdometers(
  draft: OdometerDraft,
  shift: Declared,
  lastKm: number | null,
): OdometerReading {
  const startKm = parseKm(draft.startKm);
  const endKm = parseKm(draft.endKm);
  const { startIssue, endIssue } = issuesOf(draft, { startKm, endKm }, { shift, lastKm });
  const isStartChanged = startKm !== shift.startOdometerKm;
  const isEndChanged = endKm !== shift.endOdometerKm;
  const runKm =
    !startIssue && !endIssue && startKm !== null && endKm !== null ? endKm - startKm : null;
  return {
    startKm,
    endKm,
    ...(startIssue && {
      startError: describeOdometerIssue({ field: 'startOdometerKm', code: startIssue }, lastKm),
    }),
    ...(endIssue && {
      endError: describeOdometerIssue({ field: 'endOdometerKm', code: endIssue }),
    }),
    isStartChanged,
    isEndChanged,
    runKm,
    isValid: runKm !== null,
    changes: {
      ...(isStartChanged && startKm !== null && { startOdometerKm: startKm }),
      ...(isEndChanged && endKm !== null && { endOdometerKm: endKm }),
    },
  };
}

/** One odometer the owner corrected at the settlement: what was declared and what stayed. */
export interface OdometerCorrection {
  label: 'Salida' | 'Llegada';
  declaredKm: number;
  finalKm: number;
}

type SettledOdometers = Pick<
  ShiftSettlement,
  'declaredStartOdometerKm' | 'startOdometerKm' | 'declaredEndOdometerKm' | 'endOdometerKm'
>;

/**
 * The odometers a settlement corrected, departure first; none when both stayed as declared (or
 * the settlement is older than the corrections and holds neither).
 */
export function odometerCorrections(settlement: SettledOdometers): OdometerCorrection[] {
  const pairs = [
    ['Salida', settlement.declaredStartOdometerKm, settlement.startOdometerKm],
    ['Llegada', settlement.declaredEndOdometerKm, settlement.endOdometerKm],
  ] as const;
  return pairs.flatMap(([label, declaredKm, finalKm]) =>
    declaredKm !== null && finalKm !== null && declaredKm !== finalKm
      ? [{ label, declaredKm, finalKm }]
      : [],
  );
}
