// PLAN 9.2a: a platform admin activates a plan or marks its payment as pending, by hand.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../../tests/seed/data';
import { seedEmulators } from '../../../tests/seed/seed';
import { signInAs } from '../../../tests/support/emulated-session';
import { setPlanAsAdmin } from '../../../tests/support/emulator';
import { signOutSession } from '../../data/auth-repo';
import { getDistributor, getDistributorControl } from '../../data/distributors-repo';
import { PermissionDeniedError, StatusChangeRefusedError } from '../../domain/tenancy/errors';
import {
  activateDistributor,
  hideEndedTrials,
  listDistributors,
  markDistributorPastDue,
  reactivateDistributor,
  suspendDistributor,
} from './platform-actions';

const { a: ACTIVE, c: SUSPENDED, d: TRIAL_OVER, e: UNAPPROVED } = SEED_DISTRIBUTORS;
const DAY_MS = 24 * 60 * 60 * 1000;
const LATER = new Date(Date.now() + 5 * DAY_MS);
const BEFORE = new Date(Date.now() - 5 * DAY_MS);

/** The stored status and the public "takes orders" flag, which must always agree. */
async function standingOf(d: string) {
  const [control, profile] = await Promise.all([getDistributorControl(d), getDistributor(d)]);
  return { status: control?.status, acceptingOrders: profile?.acceptingOrders };
}

beforeEach(async () => {
  await seedEmulators();
  await signInAs(SEED_USERS.admin);
});

afterAll(async () => {
  await signOutSession();
});

describe('activating a plan', () => {
  it('opens again an approved distributor whose trial is over', async () => {
    expect(await standingOf(TRIAL_OVER.id)).toEqual({ status: 'trial', acceptingOrders: false });

    expect(await activateDistributor(TRIAL_OVER.id)).toBe(true);

    expect(await standingOf(TRIAL_OVER.id)).toEqual({ status: 'active', acceptingOrders: true });
  });

  it('activates a trial that still runs, without showing a listing nobody approved', async () => {
    expect(await activateDistributor(UNAPPROVED.id)).toBe(true);

    expect(await standingOf(UNAPPROVED.id)).toEqual({ status: 'active', acceptingOrders: false });
  });

  it.each([
    ['over', BEFORE],
    ['still running', LATER],
  ])('ends a pending payment as active with the trial %s', async (_case, trialEndsAt) => {
    await setPlanAsAdmin(TRIAL_OVER.id, { status: 'pastDue', trialEndsAt });

    expect(await activateDistributor(TRIAL_OVER.id)).toBe(true);

    expect(await standingOf(TRIAL_OVER.id)).toEqual({ status: 'active', acceptingOrders: true });
  });

  it('answers false for a distributor that does not exist', async () => {
    expect(await activateDistributor('no-existe')).toBe(false);
  });
});

describe('marking a payment as pending', () => {
  it('closes an active distributor to the public', async () => {
    expect(await markDistributorPastDue(ACTIVE.id)).toBe(true);

    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'pastDue', acceptingOrders: false });
  });
});

describe('a decision taken on an old screen', () => {
  it.each([
    ['activating', activateDistributor],
    ['marking a pending payment', markDistributorPastDue],
  ])('%s never lifts a suspension', async (_what, change) => {
    await expect(change(SUSPENDED.id)).rejects.toBeInstanceOf(StatusChangeRefusedError);

    expect(await standingOf(SUSPENDED.id)).toEqual({
      status: 'suspended',
      acceptingOrders: false,
    });
  });

  it('reactivating never clears a pending payment', async () => {
    await markDistributorPastDue(ACTIVE.id);

    await expect(reactivateDistributor(ACTIVE.id)).rejects.toBeInstanceOf(StatusChangeRefusedError);

    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'pastDue', acceptingOrders: false });
  });

  it('a suspension sent at the same time as an activation always stands', async () => {
    const [suspended] = await Promise.allSettled([
      suspendDistributor(TRIAL_OVER.id),
      activateDistributor(TRIAL_OVER.id),
    ]);

    expect(suspended.status).toBe('fulfilled');
    expect(await standingOf(TRIAL_OVER.id)).toEqual({
      status: 'suspended',
      acceptingOrders: false,
    });
  });
});

describe('who may not change a plan', () => {
  it.each([
    ['its owner', SEED_USERS.ownerA],
    ['its dispatcher', SEED_USERS.dispatcherA],
    ['the owner of another distributor', SEED_USERS.ownerB],
    ['a customer', SEED_USERS.customer],
  ])('refuses %s', async (_who, user) => {
    await signInAs(user);

    await expect(activateDistributor(ACTIVE.id)).rejects.toThrow();
    await expect(markDistributorPastDue(ACTIVE.id)).rejects.toBeInstanceOf(PermissionDeniedError);

    await signInAs(SEED_USERS.admin);
    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'active', acceptingOrders: true });
  });
});

describe('opening the trials ending soon (security audit, 2026-12-21)', () => {
  it('takes out of the search a trial over that still says it takes orders', async () => {
    await setPlanAsAdmin(ACTIVE.id, { status: 'trial', trialEndsAt: BEFORE });
    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'trial', acceptingOrders: true });

    const page = await listDistributors({ filter: 'trialEnding' });
    await hideEndedTrials(page.items, new Date());

    expect(page.items.map((item) => item.distributorId)).toContain(ACTIVE.id);
    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'trial', acceptingOrders: false });
  });

  it('leaves a trial that still runs in the search', async () => {
    await setPlanAsAdmin(ACTIVE.id, { status: 'trial', trialEndsAt: LATER });

    await hideEndedTrials((await listDistributors({ filter: 'trialEnding' })).items, new Date());

    expect(await standingOf(ACTIVE.id)).toEqual({ status: 'trial', acceptingOrders: true });
  });
});
