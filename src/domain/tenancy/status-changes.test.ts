import { describe, expect, it } from 'vitest';
import { StatusChangeRefusedError } from './errors';
import { canChangeStatus, type StatusChange, statusAfterChange } from './status-changes';
import { DISTRIBUTOR_STATUSES, type DistributorStatus } from './types';

const NOW = new Date('2026-12-20T12:00:00Z');
const LATER = new Date('2026-12-25T12:00:00Z');
const BEFORE = new Date('2026-12-15T12:00:00Z');

// PLAN 9.2a. Every status against every change: null when the change does not apply.
describe('statusAfterChange', () => {
  const CASES: [StatusChange, DistributorStatus, Date, DistributorStatus | null][] = [
    ['activate', 'trial', LATER, 'active'],
    ['activate', 'trial', BEFORE, 'active'],
    ['activate', 'pastDue', LATER, 'active'],
    ['activate', 'pastDue', BEFORE, 'active'],
    ['activate', 'active', BEFORE, null],
    ['activate', 'suspended', BEFORE, null],
    ['markPastDue', 'active', BEFORE, 'pastDue'],
    ['markPastDue', 'active', LATER, 'pastDue'],
    ['markPastDue', 'trial', LATER, null],
    ['markPastDue', 'trial', BEFORE, null],
    ['markPastDue', 'pastDue', BEFORE, null],
    ['markPastDue', 'suspended', BEFORE, null],
    ['reactivate', 'suspended', LATER, 'trial'],
    ['reactivate', 'suspended', BEFORE, 'active'],
    ['reactivate', 'trial', LATER, null],
    ['reactivate', 'active', BEFORE, null],
    ['reactivate', 'pastDue', BEFORE, null],
  ];

  it.each(CASES.filter(([, , , next]) => next !== null))(
    '%s from %s with the trial end %s gives %s',
    (change, status, trialEndsAt, next) => {
      expect(canChangeStatus(change, status)).toBe(true);
      expect(statusAfterChange(change, { status, trialEndsAt }, NOW)).toBe(next);
    },
  );

  it.each(CASES.filter(([, , , next]) => next === null))(
    'refuses to %s from %s',
    (change, status, trialEndsAt) => {
      expect(canChangeStatus(change, status)).toBe(false);
      expect(() => statusAfterChange(change, { status, trialEndsAt }, NOW)).toThrow(
        StatusChangeRefusedError,
      );
    },
  );

  it.each(DISTRIBUTOR_STATUSES)('offers exactly one change from %s', (status) => {
    const changes = (['activate', 'markPastDue', 'reactivate'] as const).filter((change) =>
      canChangeStatus(change, status),
    );

    expect(changes).toHaveLength(1);
  });
});
