// PLAN 5.2 (minimum brought forward on 2026-11-22): the office approves or rejects a departure.
import { describe, expect, it } from 'vitest';
import { REJECTION_NOTE_MAX_LENGTH } from './constants';
import {
  approvalRefusal,
  canDecideShifts,
  departureMovementIdOf,
  prepareRejectionNote,
  rejectionRefusal,
} from './decision';
import { shift } from './test-fixtures';

const WAITING = shift({
  status: 'requested',
  approvedLoad: null,
  decidedBy: null,
  decidedAt: null,
});
const PLANT = { p00: 40, p01: 2 };

const approval = (change: Partial<Parameters<typeof approvalRefusal>[0]> = {}) =>
  approvalRefusal({
    deciderUid: 'owner-1',
    role: 'owner',
    writable: true,
    shift: WAITING,
    approvedLoad: { p00: 6, p01: 2 },
    plantFull: PLANT,
    ...change,
  });

describe('who decides (glp-domain §2, invariant 5)', () => {
  it.each([
    ['owner', true],
    ['dispatcher', true],
    ['driver', false],
  ] as const)('%s: %s', (role, decides) => {
    expect(canDecideShifts(role)).toBe(decides);
  });
});

describe('approvalRefusal', () => {
  it('approves what the plant holds, with other quantities than the declared ones', () => {
    expect(approval()).toBeNull();
    expect(approval({ approvedLoad: { p00: 5 } })).toBeNull();
    expect(approval({ role: 'dispatcher' })).toBeNull();
  });

  it.each([
    ['by the driver', { role: 'driver' as const }, 'notAllowed'],
    ['by its driver, now an owner', { deciderUid: WAITING.driverUid }, 'ownShift'],
    [
      'by its driver, now a dispatcher',
      { deciderUid: WAITING.driverUid, role: 'dispatcher' as const },
      'ownShift',
    ],
    ['while read-only', { writable: false }, 'readOnly'],
    ['an approved shift again', { shift: shift() }, 'notRequested'],
    ['a rejected shift', { shift: shift({ status: 'rejected' }) }, 'notRequested'],
    ['nothing', { approvedLoad: {} }, 'empty'],
    ['more than the vehicle of the shift carries', { approvedLoad: { p00: 121 } }, 'overCapacity'],
    ['more than the plant holds', { approvedLoad: { p01: 3 } }, 'notEnoughPlantStock'],
    ['a product never stocked', { approvedLoad: { p05: 1 } }, 'notEnoughPlantStock'],
  ])('refuses %s', (_case, change, refusal) => {
    expect(approval(change)).toBe(refusal);
  });
});

describe('rejecting', () => {
  it('only a waiting shift, by the office, while writable', () => {
    const request = {
      deciderUid: 'dispatcher-1',
      role: 'dispatcher' as const,
      writable: true,
      shift: WAITING,
    };
    expect(rejectionRefusal(request)).toBeNull();
    expect(rejectionRefusal({ ...request, role: 'driver' })).toBe('notAllowed');
    expect(rejectionRefusal({ ...request, deciderUid: WAITING.driverUid })).toBe('ownShift');
    expect(rejectionRefusal({ ...request, writable: false })).toBe('readOnly');
    expect(rejectionRefusal({ ...request, shift: shift() })).toBe('notRequested');
  });

  it('needs a readable reason', () => {
    expect(prepareRejectionNote('  falta   un balón ')).toEqual({
      ok: true,
      value: 'falta un balón',
    });
    expect(prepareRejectionNote(' ')).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'required' }],
    });
    expect(prepareRejectionNote('a'.repeat(REJECTION_NOTE_MAX_LENGTH + 1))).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'tooLong' }],
    });
    expect(prepareRejectionNote('…')).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'invalid' }],
    });
  });
});

describe('departureMovementIdOf', () => {
  it('is fixed by the shift and the product, so a departure is written once', () => {
    expect(departureMovementIdOf('ShiftA0000000000001', 'p03')).toBe('ShiftA0000000000001-out-p03');
  });
});
