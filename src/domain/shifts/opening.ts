import type { Helper } from '../staff/helper';
import { type Check, collectIssues, type Validated } from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';
import type { Vehicle } from '../vehicles/vehicle';
import { type VehicleSnapshot, vehicleSnapshotOf } from '../vehicles/load';
import { MAX_ODOMETER_KM } from './constants';
import { type LoadIssue, loadIssue, tidyLoad } from './load';
import type { HelperSnapshot, Load, Shift } from './shift';
import { isShiftOpen } from './status';

/** What the driver fills in to open its shift (PLAN 5.1). */
export interface ShiftOpeningInput {
  vehicleId: string;
  /** Only with a truck; null for none. */
  helperId: string | null;
  /** Full cylinders by product id; products at zero are dropped. */
  load: Readonly<Record<string, number>>;
  startOdometerKm: number;
}

/** A shift ready to be written: copies of the vehicle and the helper as they are now. */
export interface ShiftOpening {
  vehicle: VehicleSnapshot;
  helper: HelperSnapshot | null;
  declaredLoad: Load;
  startOdometerKm: number;
}

const LOAD_CHECK: Record<LoadIssue, Check> = {
  empty: 'required',
  tooManyProducts: 'tooLong',
  invalidLine: 'invalid',
  overCapacity: 'outOfRange',
};

function checkHelper(helper: Helper | undefined, vehicle: Vehicle | undefined): Check {
  if (!helper) return 'invalid';
  if (!helper.active) return 'unavailable';
  // glp-domain §2: the helper goes with the truck.
  return vehicle && vehicle.kind !== 'truck' ? 'invalid' : null;
}

function checkOdometer(km: number): Check {
  if (!Number.isInteger(km)) return 'invalid';
  return km >= 0 && km <= MAX_ODOMETER_KM ? null : 'outOfRange';
}

/**
 * Validates the opening of a shift against the vehicles and helpers of the distributor as read
 * now: an active vehicle, a helper only with a truck and only an active one, a load that fits
 * the vehicle (`loadIssue`) and a whole odometer. The rules hold the same checks.
 */
export function prepareShiftOpening(
  input: ShiftOpeningInput,
  fleet: { vehicles: readonly Vehicle[]; helpers: readonly Helper[] },
): Validated<ShiftOpening> {
  const vehicle = fleet.vehicles.find((candidate) => candidate.id === input.vehicleId);
  const helper =
    input.helperId === null
      ? null
      : fleet.helpers.find((candidate) => candidate.id === input.helperId);
  const declaredLoad = tidyLoad(input.load);
  const vehicleCheck: Check = !vehicle ? 'required' : vehicle.active ? null : 'unavailable';
  const badLoad = vehicle ? loadIssue(declaredLoad, vehicleSnapshotOf(vehicle)) : null;
  const issues = collectIssues([
    ['vehicleId', vehicleCheck],
    ['helperId', helper === null ? null : checkHelper(helper, vehicle)],
    ['load', badLoad ? LOAD_CHECK[badLoad] : null],
    ['startOdometerKm', checkOdometer(input.startOdometerKm)],
  ]);
  if (issues.length > 0 || !vehicle) return { ok: false, issues };
  return {
    ok: true,
    value: {
      vehicle: vehicleSnapshotOf(vehicle),
      helper: helper ? { helperId: helper.id, name: helper.name } : null,
      declaredLoad,
      startOdometerKm: input.startOdometerKm,
    },
  };
}

export type OpeningRefusal =
  /** Only a driver opens a shift. */
  | 'notDriver'
  /** The distributor is read-only (suspended, past due, trial over). */
  | 'readOnly'
  /** Its previous shift is still requested, approved or paused: one open shift per driver. */
  | 'shiftOpen';

/**
 * Whether this member may open a shift now, given the shift its pointer names (null for none).
 * The rules hold the same: the pointer is only replaced once that shift is over.
 */
export function openingRefusal(input: {
  role: MemberRole;
  writable: boolean;
  previous: Pick<Shift, 'status'> | null;
}): OpeningRefusal | null {
  if (input.role !== 'driver') return 'notDriver';
  if (!input.writable) return 'readOnly';
  return input.previous && isShiftOpen(input.previous.status) ? 'shiftOpen' : null;
}
