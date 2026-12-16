import {
  type Check,
  checkInteger,
  checkVisibleText,
  type FieldIssue,
  type Validated,
} from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';
import {
  MAX_EMPTIES_RECEIVED,
  MAX_SETTLEMENT_CASH_CENTS,
  SETTLEMENT_NOTE_MAX_LENGTH,
} from './constants';
import { loadLines } from './load';
import type { Load, Shift } from './shift';
import type { ShiftTally } from './tally';

/** One product of a settlement: what came back against what was expected. */
export interface SettlementLine {
  returnedFull: number;
  expectedFull: number;
  /** returned − expected: negative when cylinders are missing. */
  fullMismatch: number;
  emptiesReceived: number;
  expectedEmpties: number;
  emptiesMismatch: number;
}

/**
 * The owner's settlement of a shift (glp-domain §4, PLAN 5.5), at `shiftSettlements/{shiftId}`,
 * written with the shift going `closed`. Read only by the owner and the driver of the shift
 * (glp-domain §6.14: never the dispatcher, never another driver). Money in cents of the
 * distributor's currency. A mismatch is never adjusted in silence: any one needs the note.
 */
export interface ShiftSettlement {
  /** Same id as the shift. */
  shiftId: string;
  driverUid: string;
  /** By product of the approved load, every one of them. */
  lines: Readonly<Record<string, SettlementLine>>;
  cashReceivedCents: number;
  /** Cash of the delivered orders, computed by the owner's app. */
  expectedCashCents: number;
  cashMismatchCents: number;
  note: string | null;
  /**
   * The arrival odometer the shift came back with, and the one the settlement wrote to the
   * vehicle: the owner may correct it (security review, 2026-12-15). Null in settlements written
   * before.
   */
  declaredEndOdometerKm: number | null;
  endOdometerKm: number | null;
  /**
   * The departure odometer the shift was opened with, and the one it keeps: the owner may correct
   * it too (rules-breaker, 2026-12-16). Null in settlements written before.
   */
  declaredStartOdometerKm: number | null;
  startOdometerKm: number | null;
  settledBy: string;
  settledAt: Date;
}

/** What the owner counts when the driver comes back, as typed (missing products count 0). */
export interface SettlementCount {
  returnedFull: Readonly<Record<string, number>>;
  emptiesReceived: Readonly<Record<string, number>>;
  cashReceivedCents: number;
  note: string;
}

export type SettlementValues = Pick<
  ShiftSettlement,
  'lines' | 'cashReceivedCents' | 'expectedCashCents' | 'cashMismatchCents' | 'note'
>;

const SPACES = /\s+/g;

function lineOf(productId: string, count: SettlementCount, tally: ShiftTally): SettlementLine {
  const returnedFull = count.returnedFull[productId] ?? 0;
  const emptiesReceived = count.emptiesReceived[productId] ?? 0;
  const expectedFull = tally.stillHas[productId] ?? 0;
  const expectedEmpties = tally.emptiesExpected[productId] ?? 0;
  return {
    returnedFull,
    expectedFull,
    fullMismatch: returnedFull - expectedFull,
    emptiesReceived,
    expectedEmpties,
    emptiesMismatch: emptiesReceived - expectedEmpties,
  };
}

function countIssues(count: SettlementCount, approved: Load): FieldIssue[] {
  const products = Object.keys(approved);
  const issues: FieldIssue[] = [];
  const unknown = (map: Readonly<Record<string, number>>) =>
    Object.keys(map).some((productId) => !products.includes(productId));
  // Only the products the shift went out with.
  if (unknown(count.returnedFull)) issues.push({ field: 'returnedFull', code: 'unavailable' });
  if (unknown(count.emptiesReceived)) {
    issues.push({ field: 'emptiesReceived', code: 'unavailable' });
  }
  for (const { productId, quantity } of loadLines(approved)) {
    // Never more full cylinders back than went out.
    const full = checkInteger(count.returnedFull[productId] ?? 0, 0, quantity);
    const empties = checkInteger(count.emptiesReceived[productId] ?? 0, 0, MAX_EMPTIES_RECEIVED);
    if (full) issues.push({ field: `returnedFull.${productId}`, code: full });
    if (empties) issues.push({ field: `emptiesReceived.${productId}`, code: empties });
  }
  const cash = checkInteger(count.cashReceivedCents, 0, MAX_SETTLEMENT_CASH_CENTS);
  if (cash) issues.push({ field: 'cashReceivedCents', code: cash });
  return issues;
}

function noteCheck(note: string, mismatched: boolean): Check {
  if (note === '') return mismatched ? 'required' : null;
  return checkVisibleText(note, 1, SETTLEMENT_NOTE_MAX_LENGTH);
}

/** Whether anything counted differs from what was expected: then the note is required. */
export function hasMismatch(values: Pick<SettlementValues, 'lines' | 'cashMismatchCents'>) {
  return (
    values.cashMismatchCents !== 0 ||
    Object.values(values.lines).some(
      (line) => line.fullMismatch !== 0 || line.emptiesMismatch !== 0,
    )
  );
}

/**
 * The settlement from what the owner counted and the shift's tally (`shiftTally`): one line per
 * product of the approved load, the mismatches, and the note, required when anything differs
 * (glp-domain §4). Whole numbers: full cylinders 0 to what went out, empties 0 to
 * `MAX_EMPTIES_RECEIVED`, cash in cents 0 to `MAX_SETTLEMENT_CASH_CENTS`. The rules check the same,
 * and that the expected full cylinders are the approved load minus the shift's counter.
 */
export function prepareSettlement(
  count: SettlementCount,
  tally: ShiftTally,
): Validated<SettlementValues> {
  const issues = countIssues(count, tally.leftWith);
  if (issues.length > 0) return { ok: false, issues };
  const lines = Object.fromEntries(
    Object.keys(tally.leftWith).map((productId) => [productId, lineOf(productId, count, tally)]),
  );
  const expectedCashCents = tally.cashToHandOverCents;
  const cashMismatchCents = count.cashReceivedCents - expectedCashCents;
  const note = count.note.trim().replace(SPACES, ' ');
  const code = noteCheck(note, hasMismatch({ lines, cashMismatchCents }));
  if (code) return { ok: false, issues: [{ field: 'note', code }] };
  return {
    ok: true,
    value: {
      lines,
      cashReceivedCents: count.cashReceivedCents,
      expectedCashCents,
      cashMismatchCents,
      note: note === '' ? null : note,
    },
  };
}

export type SettlementRefusal =
  /** Only the owner settles (user 2026-12-15). */
  | 'notOwner'
  /** Nobody settles the shift it went out with (glp-domain §6.5), whatever its role now. */
  | 'ownShift'
  | 'readOnly'
  /** Only a shift that came back (`closing`) is settled, once. */
  | 'notClosing';

export function settlementRefusal(request: {
  actorUid: string;
  role: MemberRole;
  writable: boolean;
  shift: Pick<Shift, 'status' | 'driverUid'>;
}): SettlementRefusal | null {
  if (request.role !== 'owner') return 'notOwner';
  if (request.shift.driverUid === request.actorUid) return 'ownShift';
  if (!request.writable) return 'readOnly';
  return request.shift.status === 'closing' ? null : 'notClosing';
}

/**
 * Who reads a settlement (glp-domain §6.14): the owner, and the driver of that shift while it
 * still is a driver there. The rules hold the same.
 */
export function readsSettlement(
  reader: { uid: string; role: MemberRole },
  settlement: Pick<ShiftSettlement, 'driverUid'>,
): boolean {
  return (
    reader.role === 'owner' || (reader.role === 'driver' && reader.uid === settlement.driverUid)
  );
}

/**
 * The id of the movement that brings product `productId` back to the plant when shift `shiftId`
 * is settled. Fixed, so the rules find it and a return is never applied twice.
 */
export function returnMovementIdOf(shiftId: string, productId: string): string {
  return `${shiftId}-in-${productId}`;
}
