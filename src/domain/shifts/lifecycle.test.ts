// PLAN 5.3 and 5.5 (user 2026-12-15): pause and resume a shift that is out, and bring it back to
// be settled with the arrival odometer, by its driver or the office.
import { describe, expect, it } from 'vitest';
import type { MemberRole } from '../tenancy/types';
import { MAX_ODOMETER_KM, MAX_SHIFT_KM, PAUSE_TOGGLE_MIN_SECONDS } from './constants';
import {
  actsOnShift,
  closingRefusal,
  endOdometerIssue,
  pauseRefusal,
  pauseWaitMs,
  settledStartOdometerIssue,
  startOdometerIssue,
} from './lifecycle';
import { SHIFT_STATUSES } from './status';

const DRIVER = 'driver-1';
const shift = (status: (typeof SHIFT_STATUSES)[number] = 'approved') => ({
  status,
  driverUid: DRIVER,
});
const its = { actorUid: DRIVER, role: 'driver' as MemberRole, writable: true };

describe('actsOnShift', () => {
  it.each([
    ['its driver', DRIVER, 'driver', true],
    ['another driver', 'driver-2', 'driver', false],
    ['the owner', 'owner-1', 'owner', true],
    ['the dispatcher', 'dispatcher-1', 'dispatcher', true],
    ['its driver, now a dispatcher', DRIVER, 'dispatcher', true],
  ] as const)('%s: %s', (_case, actorUid, role, allowed) => {
    expect(actsOnShift({ actorUid, role, shift: shift() })).toBe(allowed);
  });
});

describe('pauseRefusal (approved ⇄ paused)', () => {
  it('pauses an approved shift and resumes a paused one', () => {
    expect(pauseRefusal({ ...its, shift: shift('approved'), to: 'paused' })).toBeNull();
    expect(pauseRefusal({ ...its, shift: shift('paused'), to: 'approved' })).toBeNull();
    const owner = { ...its, actorUid: 'owner-1', role: 'owner' as const };
    expect(pauseRefusal({ ...owner, shift: shift('approved'), to: 'paused' })).toBeNull();
  });

  it.each(SHIFT_STATUSES.filter((status) => status !== 'approved'))(
    'does not pause a shift that is %s',
    (status) => {
      expect(pauseRefusal({ ...its, shift: shift(status), to: 'paused' })).toBe('notApproved');
    },
  );

  it.each(SHIFT_STATUSES.filter((status) => status !== 'paused'))(
    'does not resume a shift that is %s',
    (status) => {
      expect(pauseRefusal({ ...its, shift: shift(status), to: 'approved' })).toBe('notPaused');
    },
  );

  it('refuses another driver and a read-only distributor', () => {
    expect(pauseRefusal({ ...its, actorUid: 'driver-2', shift: shift(), to: 'paused' })).toBe(
      'notAllowed',
    );
    expect(pauseRefusal({ ...its, writable: false, shift: shift(), to: 'paused' })).toBe(
      'readOnly',
    );
  });

  it(`waits ${PAUSE_TOGGLE_MIN_SECONDS} s since the last change of the shift`, () => {
    const updatedAt = new Date('2026-12-15T15:00:00Z');
    const after = (seconds: number) => new Date(updatedAt.getTime() + seconds * 1000);
    const changed = { ...shift(), updatedAt };
    const paused = { ...shift('paused'), updatedAt };
    const at = (now: Date) => pauseRefusal({ ...its, shift: changed, to: 'paused', now });
    expect(at(after(PAUSE_TOGGLE_MIN_SECONDS - 1))).toBe('tooSoon');
    expect(at(after(PAUSE_TOGGLE_MIN_SECONDS))).toBeNull();
    expect(pauseRefusal({ ...its, shift: paused, to: 'approved', now: after(1) })).toBe('tooSoon');
    // The status is told first; without the time nothing is assumed.
    expect(pauseRefusal({ ...its, shift: paused, to: 'paused', now: after(1) })).toBe(
      'notApproved',
    );
    expect(pauseRefusal({ ...its, shift: changed, to: 'paused' })).toBeNull();
  });

  it('pauseWaitMs counts down to 0', () => {
    const updatedAt = new Date('2026-12-15T15:00:00Z');
    expect(pauseWaitMs(updatedAt, updatedAt)).toBe(PAUSE_TOGGLE_MIN_SECONDS * 1000);
    expect(pauseWaitMs(updatedAt, new Date(updatedAt.getTime() + 4000))).toBe(
      PAUSE_TOGGLE_MIN_SECONDS * 1000 - 4000,
    );
    expect(pauseWaitMs(updatedAt, new Date(updatedAt.getTime() + 60_000))).toBe(0);
  });
});

describe('closingRefusal (approved | paused → closing)', () => {
  const free = { ...its, carryingOrder: false };

  it.each(['approved', 'paused'] as const)('brings back a shift that is %s', (status) => {
    expect(closingRefusal({ ...free, shift: shift(status) })).toBeNull();
    expect(
      closingRefusal({
        ...free,
        actorUid: 'dispatcher-1',
        role: 'dispatcher',
        shift: shift(status),
      }),
    ).toBeNull();
  });

  it.each(['requested', 'closing', 'rejected', 'closed'] as const)(
    'does not bring back a shift that is %s',
    (status) => {
      expect(closingRefusal({ ...free, shift: shift(status) })).toBe('notOut');
    },
  );

  it('waits for the order the driver still carries', () => {
    expect(closingRefusal({ ...free, carryingOrder: true, shift: shift() })).toBe('carryingOrder');
  });

  it('refuses another driver and a read-only distributor', () => {
    expect(closingRefusal({ ...free, actorUid: 'driver-2', shift: shift() })).toBe('notAllowed');
    expect(closingRefusal({ ...free, writable: false, shift: shift() })).toBe('readOnly');
  });
});

describe('endOdometerIssue', () => {
  it.each([
    [1200, 1200, null],
    [1250, 1200, null],
    [1200 + MAX_SHIFT_KM, 1200, null],
    [1201 + MAX_SHIFT_KM, 1200, 'outOfRange'],
    [MAX_ODOMETER_KM, MAX_ODOMETER_KM - MAX_SHIFT_KM, null],
    [MAX_ODOMETER_KM, 0, 'outOfRange'],
    [1199, 1200, 'notAbove'],
    [1200.5, 1200, 'invalid'],
    [-1, 0, 'outOfRange'],
    [MAX_ODOMETER_KM + 1, 0, 'outOfRange'],
  ] as const)('arrival %d after %d: %s', (end, start, issue) => {
    expect(endOdometerIssue(end, start)).toBe(issue);
  });
});

describe('startOdometerIssue', () => {
  it('compares with the last settled arrival of the vehicle, if any', () => {
    expect(startOdometerIssue(100, null)).toBeNull();
    expect(startOdometerIssue(100, 100)).toBeNull();
    expect(startOdometerIssue(99, 100)).toBe('belowLast');
  });
});

describe('settledStartOdometerIssue (the owner corrects the departure)', () => {
  const declaredStartKm = MAX_ODOMETER_KM - MAX_SHIFT_KM;

  it.each([
    ['kept as declared, even below the last arrival', declaredStartKm, 9_999_999, null],
    ['corrected on a vehicle never settled', 1200, null, null],
    ['corrected to the last arrival', 1200, 1200, null],
    ['corrected to 0', 0, null, null],
    ['corrected below the last arrival', 1199, 1200, 'notAbove'],
    ['corrected with decimals', 1200.5, null, 'invalid'],
    ['corrected below 0', -1, null, 'outOfRange'],
    ['corrected past the cap', MAX_ODOMETER_KM + 1, null, 'outOfRange'],
  ] as const)('%s', (_case, startKm, lastKm, issue) => {
    expect(settledStartOdometerIssue({ startKm, declaredStartKm, lastKm })).toBe(issue);
  });
});
