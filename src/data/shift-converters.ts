import { isProductSlot } from '../domain/catalog/catalog';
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
    createdAt,
    updatedAt: read.date('updatedAt', createdAt),
  };
};

/** The driver's latest shift there (`driverShifts/{uid}`): only the id is read. */
export const parseShiftPointer: Parser<string | null> = (_id, path, data) =>
  new FieldReader(path, data).textOrNull('shiftId');

export const shiftConverter = readOnlyConverter(parseShift);
export const shiftPointerConverter = readOnlyConverter(parseShiftPointer);
