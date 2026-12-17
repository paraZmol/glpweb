import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { CorruptDocumentError } from '../domain/tenancy/errors';
import {
  parseShift,
  parseShiftPointer,
  parseShiftSettlement,
  parseVehicleOdometer,
} from './shift-converters';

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
      // A shift written before phase 5: no counter, not brought back.
      soldLoad: null,
      lastDeliveredOrderId: null,
      endOdometerKm: null,
      endedBy: null,
      endedAt: null,
      // Never paused, or paused before the trail existed (security review, 2026-12-16).
      pausedBy: null,
      pausedAt: null,
      resumedBy: null,
      resumedAt: null,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('reads the fields of phase 5: the delivery counter and the return', () => {
    const shift = parseShift(
      's',
      PATH,
      stored({
        status: 'closing',
        soldLoad: { p00: 2 },
        lastDeliveredOrderId: 'o1',
        endOdometerKm: 1250,
        endedBy: 'driver-1',
        endedAt: Timestamp.fromDate(AT),
      }),
    );
    expect(shift).toMatchObject({
      status: 'closing',
      soldLoad: { p00: 2 },
      lastDeliveredOrderId: 'o1',
      endOdometerKm: 1250,
      endedBy: 'driver-1',
      endedAt: AT,
    });
    expect(parseShift('s', PATH, stored({ soldLoad: {} })).soldLoad).toEqual({});
  });

  it('reads who paused and who resumed the shift, and when', () => {
    const resumedAt = new Date(AT.getTime() + 60_000);
    const shift = parseShift(
      's',
      PATH,
      stored({
        status: 'approved',
        pausedBy: 'owner-1',
        pausedAt: Timestamp.fromDate(AT),
        resumedBy: 'driver-1',
        resumedAt: Timestamp.fromDate(resumedAt),
      }),
    );
    expect(shift).toMatchObject({
      pausedBy: 'owner-1',
      pausedAt: AT,
      resumedBy: 'driver-1',
      resumedAt,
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
    ['a counter keyed by something else', { soldLoad: { x: 1 } }],
  ])('refuses %s as corrupt', (_case, change) => {
    expect(() => parseShift('s', PATH, stored(change))).toThrow(CorruptDocumentError);
  });
});

describe('parseShiftPointer', () => {
  it('reads the id of the latest shift', () => {
    expect(parseShiftPointer('driver-1', 'p', { shiftId: 's' })).toBe('s');
  });
});

describe('parseVehicleOdometer', () => {
  it('reads the km', () => {
    expect(parseVehicleOdometer('v00', 'p', { km: 1250, shiftId: 's' })).toBe(1250);
  });
});

describe('parseShiftSettlement', () => {
  const LINE = {
    returnedFull: 1,
    expectedFull: 1,
    fullMismatch: 0,
    emptiesReceived: 2,
    expectedEmpties: 3,
    emptiesMismatch: -1,
  };
  const settlement = (change: Record<string, unknown> = {}) => ({
    driverUid: 'driver-1',
    lines: { p00: LINE },
    cashReceivedCents: 10000,
    expectedCashCents: 10000,
    cashMismatchCents: 0,
    note: 'Un vacío de otra marca',
    declaredEndOdometerKm: 1300,
    endOdometerKm: 1250,
    declaredStartOdometerKm: 1210,
    startOdometerKm: 1200,
    settledBy: 'owner-1',
    settledAt: Timestamp.fromDate(AT),
    ...change,
  });

  it('reads a settlement as the repository writes it', () => {
    expect(parseShiftSettlement('s', 'p', settlement())).toEqual({
      shiftId: 's',
      driverUid: 'driver-1',
      lines: { p00: LINE },
      cashReceivedCents: 10000,
      expectedCashCents: 10000,
      cashMismatchCents: 0,
      note: 'Un vacío de otra marca',
      declaredEndOdometerKm: 1300,
      endOdometerKm: 1250,
      declaredStartOdometerKm: 1210,
      startOdometerKm: 1200,
      settledBy: 'owner-1',
      settledAt: AT,
    });
  });

  it('reads a settlement written before the departure odometers with none', () => {
    const { declaredStartOdometerKm, startOdometerKm, ...older } = settlement();
    expect(declaredStartOdometerKm).toBe(1210);
    expect(startOdometerKm).toBe(1200);
    expect(parseShiftSettlement('s', 'p', older)).toMatchObject({
      declaredStartOdometerKm: null,
      startOdometerKm: null,
      endOdometerKm: 1250,
    });
  });

  it('reads a settlement written before the odometers with none', () => {
    const { declaredEndOdometerKm, endOdometerKm, ...older } = settlement();
    expect(declaredEndOdometerKm).toBe(1300);
    expect(endOdometerKm).toBe(1250);
    expect(parseShiftSettlement('s', 'p', older)).toMatchObject({
      declaredEndOdometerKm: null,
      endOdometerKm: null,
    });
  });

  it.each([
    ['a line keyed by something else', { lines: { x: LINE } }],
    ['a line without a count', { lines: { p00: { ...LINE, returnedFull: null } } }],
    ['cash with decimals', { cashReceivedCents: 1.5 }],
  ])('refuses %s as corrupt', (_case, change) => {
    expect(() => parseShiftSettlement('s', 'p', settlement(change))).toThrow(CorruptDocumentError);
  });
});
