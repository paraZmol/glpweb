import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { CorruptDocumentError } from '../domain/tenancy/errors';
import { parseShift, parseShiftPointer } from './shift-converters';

const AT = new Date('2026-11-22T12:00:00Z');
const PATH = 'distributors/d/shifts/s';

const stored = (change: Record<string, unknown> = {}) => ({
  driverUid: 'driver-1',
  driverName: 'C. Repartidor',
  status: 'requested',
  vehicle: {
    vehicleId: 'v00',
    kind: 'motorcycle',
    name: 'Moto roja',
    plate: null,
    capacityCylinders: 3,
  },
  helper: null,
  declaredLoad: { p00: 3 },
  approvedLoad: null,
  startOdometerKm: 1200,
  decidedBy: null,
  decidedAt: null,
  rejectionNote: null,
  currentOrderId: null,
  createdAt: Timestamp.fromDate(AT),
  updatedAt: Timestamp.fromDate(AT),
  ...change,
});

describe('parseShift', () => {
  it('reads a shift as the repository writes it', () => {
    expect(parseShift('s', PATH, stored())).toEqual({
      id: 's',
      driverUid: 'driver-1',
      driverName: 'C. Repartidor',
      status: 'requested',
      vehicle: {
        vehicleId: 'v00',
        kind: 'motorcycle',
        name: 'Moto roja',
        plate: null,
        capacityCylinders: 3,
      },
      helper: null,
      declaredLoad: { p00: 3 },
      approvedLoad: null,
      startOdometerKm: 1200,
      decidedBy: null,
      decidedAt: null,
      rejectionNote: null,
      currentOrderId: null,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('reads the approved load and the helper', () => {
    const shift = parseShift(
      's',
      PATH,
      stored({ approvedLoad: { p00: 2 }, helper: { helperId: 'h00', name: 'P. Ayudante' } }),
    );
    expect(shift).toMatchObject({
      approvedLoad: { p00: 2 },
      helper: { helperId: 'h00', name: 'P. Ayudante' },
    });
  });

  it.each([
    ['an unknown status', { status: 'lost' }],
    ['a load keyed by something else', { declaredLoad: { x: 1 } }],
    ['half a cylinder', { declaredLoad: { p00: 1.5 } }],
    ['no vehicle copy', { vehicle: null }],
    ['an odometer with decimals', { startOdometerKm: 1.5 }],
  ])('refuses %s as corrupt', (_case, change) => {
    expect(() => parseShift('s', PATH, stored(change))).toThrow(CorruptDocumentError);
  });
});

describe('parseShiftPointer', () => {
  it('reads the id of the latest shift', () => {
    expect(parseShiftPointer('driver-1', 'p', { shiftId: 's' })).toBe('s');
  });
});
