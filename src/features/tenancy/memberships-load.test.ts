import { describe, expect, it, vi } from 'vitest';
import { OfflineError, PermissionDeniedError } from '../../domain/tenancy/errors';
import type { Member, MemberRole } from '../../domain/tenancy/types';
import { loadMemberships, membershipLoader, type MembershipSources } from './memberships-load';

const AT = new Date('2026-12-28T15:00:00Z');

function member(distributorId: string, role: MemberRole = 'driver'): Member {
  return {
    uid: 'u1',
    distributorId,
    role,
    active: true,
    displayName: 'A. Persona',
    distributorName: 'Gas Demo',
    createdAt: AT,
    updatedAt: AT,
  };
}

/** The read brings `read`; the server answers `confirm` (a value, or a failure to throw). */
function sources(read: Member[], confirm: Member | null | Error = null) {
  return {
    list: vi.fn(async () => read),
    confirmOnServer: vi.fn(async () => {
      if (confirm instanceof Error) throw confirm;
      return confirm;
    }),
  } satisfies MembershipSources;
}

// PLAN §11, 2026-12-28: a tab may read the memberships from the shared cache without a new one.
describe('loadMemberships', () => {
  it('does not ask the server when nothing is expected', async () => {
    const from = sources([member('a')]);
    expect(await loadMemberships('u1', null, from)).toEqual([member('a')]);
    expect(from.confirmOnServer).not.toHaveBeenCalled();
  });

  it('does not ask the server when the read brings the expected membership', async () => {
    const from = sources([member('a')]);
    expect(await loadMemberships('u1', 'a', from)).toEqual([member('a')]);
    expect(from.confirmOnServer).not.toHaveBeenCalled();
  });

  it('adds the membership the server confirms when the read lacks it, owner first', async () => {
    const from = sources([member('b')], member('a', 'owner'));
    expect(await loadMemberships('u1', 'a', from)).toEqual([member('a', 'owner'), member('b')]);
    expect(from.confirmOnServer).toHaveBeenCalledWith('a', 'u1');
  });

  it('settles with the read as it came when the server has no such membership', async () => {
    expect(await loadMemberships('u1', 'a', sources([member('b')], null))).toEqual([member('b')]);
  });

  // role-walker, 2026-12-29: shown without it, the new panel said "not for your account" for good.
  it('fails without a connection rather than give a list known to lack the new role', async () => {
    const from = sources([member('b')], new OfflineError());
    await expect(loadMemberships('u1', 'a', from)).rejects.toBeInstanceOf(OfflineError);
  });

  it('lets any other failure of the confirmation through', async () => {
    const from = sources([], new PermissionDeniedError());
    await expect(loadMemberships('u1', 'a', from)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('membershipLoader', () => {
  it('confirms an expected membership once: later loads read as usual', async () => {
    const from = sources([], member('a'));
    const loader = membershipLoader(from);
    loader.expect('u1', 'a');

    expect(await loader.load('u1')).toEqual([member('a')]);
    await loader.load('u1');

    expect(from.confirmOnServer).toHaveBeenCalledTimes(1);
  });

  it('forgets the expectation as soon as a read brings it', async () => {
    const from = sources([member('a')], member('a'));
    const loader = membershipLoader(from);
    loader.expect('u1', 'a');

    await loader.load('u1');
    from.list.mockResolvedValue([]);
    await loader.load('u1');

    expect(from.confirmOnServer).not.toHaveBeenCalled();
  });

  it('tries the confirmation again on the next load after one without a connection', async () => {
    const from = sources([], new OfflineError());
    const loader = membershipLoader(from);
    loader.expect('u1', 'a');

    await expect(loader.load('u1')).rejects.toBeInstanceOf(OfflineError);
    from.confirmOnServer.mockResolvedValue(member('a'));
    expect(await loader.load('u1')).toEqual([member('a')]);
    await loader.load('u1');

    expect(from.confirmOnServer).toHaveBeenCalledTimes(2);
  });

  it('does not confirm for another account what one account expected', async () => {
    const from = sources([], member('a'));
    const loader = membershipLoader(from);
    loader.expect('u1', 'a');

    await loader.load('u2');

    expect(from.confirmOnServer).not.toHaveBeenCalled();
  });

  it('keeps an expectation asked anew while a load was running', async () => {
    const from = sources([], member('b'));
    const loader = membershipLoader(from);
    loader.expect('u1', 'a');
    const running = loader.load('u1');
    loader.expect('u1', 'b');
    await running;

    await loader.load('u1');

    expect(from.confirmOnServer).toHaveBeenLastCalledWith('b', 'u1');
    expect(from.confirmOnServer).toHaveBeenCalledTimes(2);
  });
});
