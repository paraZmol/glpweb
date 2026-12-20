// PLAN 9.1a: the platform list of the trials that end within seven days or are already over.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { setPlanAsAdmin } from '../../tests/support/emulator';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { trialEndingLimit } from '../domain/tenancy/status';
import { signOutSession } from './auth-repo';
import { listDistributors, type PageCursor } from './platform-repo';

const { a: OVER, b: AT_THE_LIMIT, c: TOMORROW, d: PAST_DUE, e: LATER } = SEED_DISTRIBUTORS;
const NOW = new Date();
const inMs = (ms: number) => new Date(NOW.getTime() + ms);
const DAY_MS = 24 * 60 * 60 * 1000;
/** By the end of their trial, which is not the order of their creation or of their ids. */
const EXPECTED = [OVER.id, TOMORROW.id, AT_THE_LIMIT.id];

const idsOf = (items: { distributorId: string }[]) => items.map((item) => item.distributorId);

beforeAll(async () => {
  await seedEmulators();
  await setPlanAsAdmin(AT_THE_LIMIT.id, { status: 'trial', trialEndsAt: trialEndingLimit(NOW) });
  await setPlanAsAdmin(OVER.id, { status: 'trial', trialEndsAt: inMs(-40 * DAY_MS) });
  await setPlanAsAdmin(TOMORROW.id, { status: 'trial', trialEndsAt: inMs(DAY_MS) });
  await setPlanAsAdmin(PAST_DUE.id, { status: 'pastDue', trialEndsAt: inMs(DAY_MS) });
  await setPlanAsAdmin(LATER.id, {
    status: 'trial',
    trialEndsAt: new Date(trialEndingLimit(NOW).getTime() + 1000),
  });
});

afterAll(async () => {
  await signOutSession();
});

describe('listDistributors — trials that end soon', () => {
  it('lists them by the end of the trial, the ones already over first, and no other', async () => {
    await signInAs(SEED_USERS.admin);

    const page = await listDistributors({ filter: 'trialEnding', now: NOW });

    expect(idsOf(page.items)).toEqual(EXPECTED);
    expect(page.next).toBeNull();
  });

  it('takes the time of the device when none is given', async () => {
    await signInAs(SEED_USERS.admin);

    const page = await listDistributors({ filter: 'trialEnding' });

    expect(idsOf(page.items).slice(0, EXPECTED.length)).toEqual(EXPECTED);
  });

  it.each([1, 2, 3])(
    'walks them %i at a time in the same order, none repeated or lost',
    async (pageSize) => {
      await signInAs(SEED_USERS.admin);
      const seen: string[] = [];
      let after: PageCursor | null = null;
      let pages = 0;

      do {
        const page = await listDistributors({ filter: 'trialEnding', pageSize, after, now: NOW });
        seen.push(...idsOf(page.items));
        after = page.next;
        pages += 1;
      } while (after !== null);

      expect(seen).toEqual(EXPECTED);
      expect(pages).toBe(Math.ceil(EXPECTED.length / pageSize));
    },
  );
});

describe('who may not list them', () => {
  it.each([
    ['an owner whose trial is in the list', SEED_USERS.ownerA],
    ['a dispatcher', SEED_USERS.dispatcherA],
    ['a customer', SEED_USERS.customer],
  ])('refuses %s', async (_who, user) => {
    await signInAs(user);

    await expect(listDistributors({ filter: 'trialEnding' })).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('refuses a visitor without a session', async () => {
    await signOutSession();

    await expect(listDistributors({ filter: 'trialEnding' })).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});
