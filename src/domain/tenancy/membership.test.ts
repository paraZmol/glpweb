import { describe, expect, it } from 'vitest';
import {
  activeMemberships,
  hasAnyRole,
  hasMembershipIn,
  hasStandingChanged,
  pickCurrentMembership,
  sortMemberships,
  withConfirmedMembership,
} from './membership';
import { type Member, type MemberRole, OFFICE_ROLES } from './types';

const AT = new Date('2026-03-10T15:00:00Z');

function member(distributorId: string, role: MemberRole, active = true): Member {
  return {
    uid: 'u1',
    distributorId,
    role,
    active,
    displayName: 'A. Persona',
    distributorName: 'Gas Demo',
    createdAt: AT,
    updatedAt: AT,
  };
}

describe('activeMemberships', () => {
  it('drops deactivated memberships', () => {
    const list = [member('a', 'owner'), member('b', 'driver', false)];
    expect(activeMemberships(list).map((m) => m.distributorId)).toEqual(['a']);
  });
});

describe('sortMemberships', () => {
  it('puts owner first, then dispatcher, then driver, then by id', () => {
    const list = [
      member('z', 'driver'),
      member('b', 'owner'),
      member('m', 'dispatcher'),
      member('a', 'owner'),
    ];
    expect(sortMemberships(list).map((m) => m.distributorId)).toEqual(['a', 'b', 'm', 'z']);
  });
});

describe('pickCurrentMembership', () => {
  const list = [member('a', 'driver'), member('b', 'owner'), member('c', 'dispatcher', false)];

  it('keeps the remembered distributor when the account still belongs to it', () => {
    expect(pickCurrentMembership(list, 'a')?.distributorId).toBe('a');
  });

  it('falls back to the first usable membership when nothing is remembered', () => {
    expect(pickCurrentMembership(list, null)?.distributorId).toBe('b');
  });

  it('ignores a remembered distributor the account no longer belongs to', () => {
    expect(pickCurrentMembership(list, 'gone')?.distributorId).toBe('b');
  });

  it('ignores a remembered distributor where the member was deactivated', () => {
    expect(pickCurrentMembership(list, 'c')?.distributorId).toBe('b');
  });

  it('returns null without usable memberships', () => {
    expect(pickCurrentMembership([], 'a')).toBeNull();
    expect(pickCurrentMembership([member('a', 'owner', false)], 'a')).toBeNull();
  });
});

describe('hasAnyRole', () => {
  it.each([
    ['owner', true, true],
    ['dispatcher', true, true],
    ['driver', true, false],
    ['owner', false, false],
  ] as const)('%s (active %s) in the office → %s', (role, active, expected) => {
    expect(hasAnyRole(member('a', role, active), OFFICE_ROLES)).toBe(expected);
  });

  it('is false without a membership', () => {
    expect(hasAnyRole(null, OFFICE_ROLES)).toBe(false);
  });
});

// PLAN 2.11: a role withdrawn under an open session.
describe('hasStandingChanged', () => {
  const held = member('a', 'dispatcher');

  it('is false while the member document says what the panels work with', () => {
    expect(hasStandingChanged(held, member('a', 'dispatcher'))).toBe(false);
  });

  it('ignores a new copy of the name of the distributor', () => {
    const renamed = { ...member('a', 'dispatcher'), distributorName: 'Gas Demo Renombrada' };

    expect(hasStandingChanged(held, renamed)).toBe(false);
  });

  it.each([
    ['the role changed', member('a', 'driver')],
    ['the member was deactivated', member('a', 'dispatcher', false)],
    ['the member document is gone', null],
  ])('is true when %s', (_case, current) => {
    expect(hasStandingChanged(held, current)).toBe(true);
  });
});

describe('hasMembershipIn', () => {
  it.each([
    { list: [member('a', 'driver')], id: 'a', expected: true },
    { list: [member('a', 'driver', false)], id: 'a', expected: true },
    { list: [member('a', 'driver')], id: 'b', expected: false },
    { list: [], id: 'a', expected: false },
  ])('is $expected for $id', ({ list, id, expected }) => {
    expect(hasMembershipIn(list, id)).toBe(expected);
  });
});

describe('withConfirmedMembership', () => {
  it('adds a membership the list did not bring', () => {
    const list = [member('a', 'owner')];
    expect(withConfirmedMembership(list, member('b', 'driver'))).toEqual([
      member('a', 'owner'),
      member('b', 'driver'),
    ]);
  });

  it('puts the confirmed copy in place of an older one of the same distributor', () => {
    const list = [member('a', 'driver', false), member('b', 'owner')];
    expect(withConfirmedMembership(list, member('a', 'driver'))).toEqual([
      member('b', 'owner'),
      member('a', 'driver'),
    ]);
  });

  it('leaves the list as it is when nothing was confirmed', () => {
    const list = [member('a', 'owner')];
    expect(withConfirmedMembership(list, null)).toEqual(list);
  });
});
