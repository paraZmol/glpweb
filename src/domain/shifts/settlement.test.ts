// PLAN 5.5 (user 2026-12-15): the owner settles a shift that came back; every mismatch needs a
// note (glp-domain §4); only the owner settles, never the driver of the shift.
import { describe, expect, it } from 'vitest';
import type { MemberRole } from '../tenancy/types';
import {
  MAX_EMPTIES_RECEIVED,
  MAX_SETTLEMENT_CASH_CENTS,
  SETTLEMENT_NOTE_MAX_LENGTH,
} from './constants';
import {
  hasMismatch,
  prepareSettlement,
  readsSettlement,
  returnMovementIdOf,
  type SettlementCount,
  settlementRefusal,
} from './settlement';
import { SHIFT_STATUSES } from './status';
import type { ShiftTally } from './tally';

const TALLY: ShiftTally = {
  leftWith: { p00: 6, p01: 2 },
  delivered: { p00: 3, p01: 1 },
  stillHas: { p00: 3, p01: 1 },
  emptiesExpected: { p00: 3 },
  collectedCents: { cash: 28900, yape: 5200, plin: 0 },
  cashToHandOverCents: 28900,
  deliveredOrders: 2,
};

const BALANCED: SettlementCount = {
  returnedFull: { p00: 3, p01: 1 },
  emptiesReceived: { p00: 3 },
  cashReceivedCents: 28900,
  note: '',
};

const count = (change: Partial<SettlementCount> = {}): SettlementCount => ({
  ...BALANCED,
  ...change,
});

describe('prepareSettlement', () => {
  it('settles what was expected without a note, one line per product of the load', () => {
    expect(prepareSettlement(BALANCED, TALLY)).toEqual({
      ok: true,
      value: {
        lines: {
          p00: {
            returnedFull: 3,
            expectedFull: 3,
            fullMismatch: 0,
            emptiesReceived: 3,
            expectedEmpties: 3,
            emptiesMismatch: 0,
          },
          p01: {
            returnedFull: 1,
            expectedFull: 1,
            fullMismatch: 0,
            emptiesReceived: 0,
            expectedEmpties: 0,
            emptiesMismatch: 0,
          },
        },
        cashReceivedCents: 28900,
        expectedCashCents: 28900,
        cashMismatchCents: 0,
        note: null,
      },
    });
  });

  it('keeps a note given without a mismatch, tidied', () => {
    const prepared = prepareSettlement(count({ note: '  Todo   bien ' }), TALLY);
    expect(prepared.ok && prepared.value.note).toBe('Todo bien');
  });

  it.each([
    ['a missing full cylinder', { returnedFull: { p00: 2, p01: 1 } }],
    ['a missing empty', { emptiesReceived: { p00: 2 } }],
    ['an empty more than expected', { emptiesReceived: { p00: 3, p01: 1 } }],
    ['less cash', { cashReceivedCents: 28800 }],
    ['more cash', { cashReceivedCents: 29000 }],
  ])('needs the note with %s, and records the mismatch', (_case, change) => {
    expect(prepareSettlement(count(change), TALLY)).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'required' }],
    });
    const prepared = prepareSettlement(count({ ...change, note: 'Lo explica' }), TALLY);
    expect(prepared.ok && hasMismatch(prepared.value)).toBe(true);
  });

  it('records the mismatches with their sign', () => {
    const prepared = prepareSettlement(
      count({ returnedFull: { p00: 2, p01: 1 }, cashReceivedCents: 28800, note: 'Faltan' }),
      TALLY,
    );
    expect(prepared.ok && prepared.value.lines.p00?.fullMismatch).toBe(-1);
    expect(prepared.ok && prepared.value.cashMismatchCents).toBe(-100);
  });

  it(`takes a note of up to ${SETTLEMENT_NOTE_MAX_LENGTH}, visible`, () => {
    const longest = 'ñ'.repeat(SETTLEMENT_NOTE_MAX_LENGTH);
    expect(prepareSettlement(count({ cashReceivedCents: 0, note: longest }), TALLY).ok).toBe(true);
    expect(prepareSettlement(count({ cashReceivedCents: 0, note: `${longest}a` }), TALLY)).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'tooLong' }],
    });
    expect(prepareSettlement(count({ cashReceivedCents: 0, note: '​' }), TALLY)).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'invalid' }],
    });
  });

  it.each([
    ['more full cylinders back than went out', { returnedFull: { p00: 7 } }, 'returnedFull.p00'],
    ['a negative count', { returnedFull: { p00: -1 } }, 'returnedFull.p00'],
    ['half a cylinder', { emptiesReceived: { p00: 1.5 } }, 'emptiesReceived.p00'],
    [
      `more than ${MAX_EMPTIES_RECEIVED} empties`,
      { emptiesReceived: { p00: MAX_EMPTIES_RECEIVED + 1 } },
      'emptiesReceived.p00',
    ],
    ['a product that did not go out', { returnedFull: { p03: 1 } }, 'returnedFull'],
    [
      'empties of a product that did not go out',
      { emptiesReceived: { p03: 1 } },
      'emptiesReceived',
    ],
    ['negative cash', { cashReceivedCents: -1 }, 'cashReceivedCents'],
    ['cash with decimals', { cashReceivedCents: 10.5 }, 'cashReceivedCents'],
    [
      'cash past the cap',
      { cashReceivedCents: MAX_SETTLEMENT_CASH_CENTS + 1 },
      'cashReceivedCents',
    ],
  ])('refuses %s', (_case, change, field) => {
    const prepared = prepareSettlement(count(change), TALLY);
    expect(prepared.ok).toBe(false);
    expect(!prepared.ok && prepared.issues.map((issue) => issue.field)).toContain(field);
  });

  it('counts a product left out as zero', () => {
    const prepared = prepareSettlement(
      count({ returnedFull: { p00: 3 }, note: 'Falta el de 45' }),
      TALLY,
    );
    expect(prepared.ok && prepared.value.lines.p01?.returnedFull).toBe(0);
  });
});

describe('settlementRefusal (only the owner, never its own shift)', () => {
  const owner = { actorUid: 'owner-1', role: 'owner' as MemberRole, writable: true };
  const closing = { status: 'closing', driverUid: 'driver-1' } as const;

  it('lets the owner settle a shift that came back', () => {
    expect(settlementRefusal({ ...owner, shift: closing })).toBeNull();
  });

  it.each(['dispatcher', 'driver'] as const)('refuses the %s', (role) => {
    expect(settlementRefusal({ ...owner, role, shift: closing })).toBe('notOwner');
  });

  it('refuses the driver of the shift that became owner (glp-domain §6.5)', () => {
    expect(settlementRefusal({ ...owner, actorUid: 'driver-1', shift: closing })).toBe('ownShift');
  });

  it('refuses a read-only distributor', () => {
    expect(settlementRefusal({ ...owner, writable: false, shift: closing })).toBe('readOnly');
  });

  it.each(SHIFT_STATUSES.filter((status) => status !== 'closing'))(
    'refuses a shift that is %s',
    (status) => {
      expect(settlementRefusal({ ...owner, shift: { ...closing, status } })).toBe('notClosing');
    },
  );
});

describe('readsSettlement (glp-domain §6.14)', () => {
  const settlement = { driverUid: 'driver-1' };

  it.each([
    ['the owner', 'owner-1', 'owner', true],
    ['the driver of the shift', 'driver-1', 'driver', true],
    ['another driver', 'driver-2', 'driver', false],
    ['the dispatcher', 'dispatcher-1', 'dispatcher', false],
    ['the driver of the shift, now a dispatcher', 'driver-1', 'dispatcher', false],
  ] as const)('%s: %s', (_case, uid, role, reads) => {
    expect(readsSettlement({ uid, role }, settlement)).toBe(reads);
  });
});

describe('returnMovementIdOf', () => {
  it('is fixed by the shift and the product', () => {
    expect(returnMovementIdOf('ShiftAbc0000000000001', 'p03')).toBe('ShiftAbc0000000000001-in-p03');
  });
});
