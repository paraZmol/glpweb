// Shared data of the shift tests: invented names and plates (the repo is public).
import type { Helper } from '../staff/helper';
import type { Vehicle } from '../vehicles/vehicle';
import type { Shift } from './shift';

export const AT = new Date('2026-11-22T12:00:00Z');

export function vehicle(change: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'v00',
    kind: 'motorcycle',
    name: 'Moto roja',
    plate: 'DEM-001',
    capacityCylinders: 3,
    active: true,
    createdAt: AT,
    updatedAt: AT,
    ...change,
  };
}

export const MOTO = vehicle();
export const TRUCK = vehicle({
  id: 'v01',
  kind: 'truck',
  name: 'Camión 1',
  capacityCylinders: 120,
});
export const RETIRED_VEHICLE = vehicle({ id: 'v02', name: 'Trimoto vieja', active: false });

export const HELPER: Helper = {
  id: 'h00',
  name: 'P. Ayudante',
  active: true,
  createdAt: AT,
  updatedAt: AT,
};
export const GONE_HELPER: Helper = { ...HELPER, id: 'h01', name: 'Q. Ayudante', active: false };

export function shift(change: Partial<Shift> = {}): Shift {
  return {
    id: 'shift-1',
    driverUid: 'driver-1',
    driverName: 'C. Repartidor',
    status: 'approved',
    vehicle: {
      vehicleId: 'v01',
      kind: 'truck',
      name: 'Camión 1',
      plate: 'DEM-002',
      capacityCylinders: 120,
    },
    helper: null,
    declaredLoad: { p00: 6, p01: 2 },
    approvedLoad: { p00: 6, p01: 2 },
    startOdometerKm: 1200,
    decidedBy: 'owner-1',
    decidedAt: AT,
    rejectionNote: null,
    currentOrderId: null,
    soldLoad: {},
    lastDeliveredOrderId: null,
    endOdometerKm: null,
    endedBy: null,
    endedAt: null,
    pausedBy: null,
    pausedAt: null,
    resumedBy: null,
    resumedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...change,
  };
}
