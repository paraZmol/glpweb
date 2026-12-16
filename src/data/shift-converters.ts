import { isProductSlot } from '../domain/catalog/catalog';
import type { SettlementLine, ShiftSettlement } from '../domain/shifts/settlement';
import type { HelperSnapshot, Load, Shift } from '../domain/shifts/shift';
import { SHIFT_STATUSES } from '../domain/shifts/status';
import type { VehicleSnapshot } from '../domain/vehicles/load';
import { VEHICLE_KINDS } from '../domain/vehicles/vehicle';
import { FieldReader, type Parser, readOnlyConverter } from './converters';

// Shifts (PLAN 5.1–5.2, minimum brought forward on 2026-11-22), apart from converters.ts so that
// file does not grow further. Same contract: a required field that is missing or of another type
// is a corrupt document; fields added later read with a default.

const isWhole = (value: unknown): value is number => Number.isSafeInteger(value);
const isText = (value: unknown): value is string => typeof value === 'string';

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readLoad(read: FieldReader, key: string, value: unknown): Load {
  const load = recordOf(value);
  if (!load) return read.fail(key, 'a load by product');
  const entries = Object.entries(load);
  if (entries.some(([productId, quantity]) => !isProductSlot(productId) || !isWhole(quantity))) {
    return read.fail(key, 'whole cylinders by product slot');
  }
  return Object.fromEntries(entries) as Load;
}

function readVehicle(read: FieldReader, value: unknown): VehicleSnapshot {
  const vehicle = recordOf(value);
  const kind = vehicle?.kind;
  if (
    !vehicle ||
    !isText(vehicle.vehicleId) ||
    !(VEHICLE_KINDS as readonly unknown[]).includes(kind) ||
    !isText(vehicle.name) ||
    !(vehicle.plate === null || isText(vehicle.plate)) ||
    !isWhole(vehicle.capacityCylinders)
  ) {
    return read.fail('vehicle', 'a copy of a vehicle');
  }
  return {
    vehicleId: vehicle.vehicleId,
    kind: kind as VehicleSnapshot['kind'],
    name: vehicle.name,
    plate: vehicle.plate as string | null,
    capacityCylinders: vehicle.capacityCylinders,
  };
}

function readHelper(value: unknown): HelperSnapshot | null {
  const helper = recordOf(value);
  if (!helper || !isText(helper.helperId) || !isText(helper.name)) return null;
  return { helperId: helper.helperId, name: helper.name };
}

export const parseShift: Parser<Shift> = (id, path, data) => {
  const read = new FieldReader(path, data);
  const createdAt = read.date('createdAt');
  return {
    id,
    driverUid: read.text('driverUid'),
    driverName: read.text('driverName', ''),
    status: read.oneOf('status', SHIFT_STATUSES),
    vehicle: readVehicle(read, data.vehicle),
    helper: readHelper(data.helper),
    declaredLoad: readLoad(read, 'declaredLoad', data.declaredLoad),
    approvedLoad:
      data.approvedLoad === null || data.approvedLoad === undefined
        ? null
        : readLoad(read, 'approvedLoad', data.approvedLoad),
    startOdometerKm: read.integerOrNull('startOdometerKm') ?? read.fail('startOdometerKm', 'km'),
    decidedBy: read.textOrNull('decidedBy'),
    decidedAt: read.dateOrNull('decidedAt'),
    rejectionNote: read.textOrNull('rejectionNote'),
    currentOrderId: read.textOrNull('currentOrderId'),
    // Phase 5 (PLAN 5.4–5.5): absent in shifts written before.
    soldLoad:
      data.soldLoad === null || data.soldLoad === undefined
        ? null
        : readLoad(read, 'soldLoad', data.soldLoad),
    lastDeliveredOrderId: read.textOrNull('lastDeliveredOrderId'),
    endOdometerKm: read.integerOrNull('endOdometerKm'),
    endedBy: read.textOrNull('endedBy'),
    endedAt: read.dateOrNull('endedAt'),
    // Added on 2026-12-16 (security review): absent until the first pause or resume.
    pausedBy: read.textOrNull('pausedBy'),
    pausedAt: read.dateOrNull('pausedAt'),
    resumedBy: read.textOrNull('resumedBy'),
    resumedAt: read.dateOrNull('resumedAt'),
    createdAt,
    updatedAt: read.date('updatedAt', createdAt),
  };
};

/**
 * The latest shift of a driver (`driverShifts/{uid}`) or of a helper (`helperShifts/{h}`): only
 * the id is read.
 */
export const parseShiftPointer: Parser<string | null> = (_id, path, data) =>
  new FieldReader(path, data).textOrNull('shiftId');

/** The arrival of the last settled shift of a vehicle (`vehicleOdometers/{v}`): the km. */
export const parseVehicleOdometer: Parser<number | null> = (_id, path, data) =>
  new FieldReader(path, data).integerOrNull('km');

const LINE_FIELDS = [
  'returnedFull',
  'expectedFull',
  'fullMismatch',
  'emptiesReceived',
  'expectedEmpties',
  'emptiesMismatch',
] as const satisfies readonly (keyof SettlementLine)[];

function readSettlementLines(read: FieldReader, value: unknown): Record<string, SettlementLine> {
  const lines = recordOf(value);
  if (!lines) return read.fail('lines', 'a line by product');
  return Object.fromEntries(
    Object.entries(lines).map(([productId, raw]) => {
      const line = recordOf(raw);
      if (!isProductSlot(productId) || !line || !LINE_FIELDS.every((key) => isWhole(line[key]))) {
        return read.fail('lines', 'whole counts by product slot');
      }
      return [productId, Object.fromEntries(LINE_FIELDS.map((key) => [key, line[key]]))];
    }),
  ) as unknown as Record<string, SettlementLine>;
}

export const parseShiftSettlement: Parser<ShiftSettlement> = (id, path, data) => {
  const read = new FieldReader(path, data);
  return {
    shiftId: id,
    driverUid: read.text('driverUid'),
    lines: readSettlementLines(read, data.lines),
    cashReceivedCents:
      read.integerOrNull('cashReceivedCents') ?? read.fail('cashReceivedCents', 'cents'),
    expectedCashCents:
      read.integerOrNull('expectedCashCents') ?? read.fail('expectedCashCents', 'cents'),
    cashMismatchCents:
      read.integerOrNull('cashMismatchCents') ?? read.fail('cashMismatchCents', 'cents'),
    note: read.textOrNull('note'),
    // Added on 2026-12-15 (security review): absent in settlements written before.
    declaredEndOdometerKm: read.integerOrNull('declaredEndOdometerKm'),
    endOdometerKm: read.integerOrNull('endOdometerKm'),
    // Added on 2026-12-16 (rules-breaker): absent in settlements written before.
    declaredStartOdometerKm: read.integerOrNull('declaredStartOdometerKm'),
    startOdometerKm: read.integerOrNull('startOdometerKm'),
    settledBy: read.text('settledBy'),
    settledAt: read.date('settledAt'),
  };
};

export const shiftConverter = readOnlyConverter(parseShift);
export const shiftPointerConverter = readOnlyConverter(parseShiftPointer);
export const vehicleOdometerConverter = readOnlyConverter(parseVehicleOdometer);
export const shiftSettlementConverter = readOnlyConverter(parseShiftSettlement);
