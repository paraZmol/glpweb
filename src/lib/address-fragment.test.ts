import { describe, expect, it, vi } from 'vitest';
import {
  type AddressBar,
  dropAddressFragment,
  heldFragment,
  keepFragmentOnReload,
  reloadKeepingFragment,
  reloadKeepingFragmentFor,
} from './address-fragment';

function barAt(pathname: string, search: string, hash: string) {
  const replaceState = vi.fn();
  const state = { key: 'router-entry' };
  const bar: AddressBar = {
    location: { pathname, search, hash },
    history: { state, replaceState },
  };
  return { bar, replaceState, state };
}

// PLAN §11 (2026-10-16): /unirme keeps the code in memory, not in the address bar.
describe('dropAddressFragment', () => {
  it('leaves path and query, keeps the state of the entry and drops the fragment', () => {
    const { bar, replaceState, state } = barAt('/unirme', '?x=1', '#d=seed-dist-a&c=Code');

    dropAddressFragment(bar);

    expect(replaceState).toHaveBeenCalledWith(state, '', '/unirme?x=1');
  });

  it('does nothing when there is no fragment', () => {
    const { bar, replaceState } = barAt('/unirme', '', '');

    dropAddressFragment(bar);

    expect(replaceState).not.toHaveBeenCalled();
  });
});

// Role-walker 2026-12-23: "Actualizar" of a new version on /unirme lost the invitation.
describe('reloadKeepingFragment', () => {
  const reloadingBar = () => {
    const { bar, replaceState, state } = barAt('/unirme', '', '');
    const reload = vi.fn();
    return { bar: { ...bar, location: { ...bar.location, reload } }, replaceState, reload, state };
  };

  it('puts the kept fragment back in the address before reloading', () => {
    const forget = keepFragmentOnReload('#d=seed-dist-a&c=Code');
    const { bar, replaceState, reload, state } = reloadingBar();

    reloadKeepingFragment(bar);

    expect(replaceState).toHaveBeenCalledWith(state, '', '/unirme#d=seed-dist-a&c=Code');
    expect(reload).toHaveBeenCalledOnce();
    forget();
  });

  it('reloads the address as it is once the page forgot the fragment', () => {
    keepFragmentOnReload('#d=seed-dist-a&c=Code')();
    const { bar, replaceState, reload } = reloadingBar();

    reloadKeepingFragment(bar);

    expect(replaceState).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  // rg 2026-12-28: a session lost in another tab took /unirme down before the reload came.
  it('puts back a fragment read earlier, after the page that held it went', () => {
    const forget = keepFragmentOnReload('#d=seed-dist-a&c=Code');
    const held = heldFragment();
    forget();
    const { bar, replaceState, reload, state } = reloadingBar();

    reloadKeepingFragment(bar, held);

    expect(replaceState).toHaveBeenCalledWith(state, '', '/unirme#d=seed-dist-a&c=Code');
    expect(reload).toHaveBeenCalledOnce();
  });
});

// security-auditor 2026-12-28: the clean-up before that reload can take seconds; meanwhile the
// person may leave the invitation, and the code must not show on another page.
describe('reloadKeepingFragmentFor', () => {
  const FRAGMENT = '#d=seed-dist-a&c=Code';
  const reloadingAt = (pathname: string, search: string) => {
    const { bar, replaceState, state } = barAt(pathname, search, '');
    const reload = vi.fn();
    return { bar: { ...bar, location: { ...bar.location, reload } }, replaceState, reload, state };
  };

  it('reloads another page without the fragment', () => {
    const { bar, replaceState, reload } = reloadingAt('/', '');

    reloadKeepingFragmentFor('/unirme', FRAGMENT, bar);

    expect(replaceState).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('puts the fragment back on the sign-in that returns to the page', () => {
    const { bar, replaceState, reload, state } = reloadingAt('/ingresar', '?desde=%2Funirme');

    reloadKeepingFragmentFor('/unirme', FRAGMENT, bar);

    expect(replaceState).toHaveBeenCalledWith(state, '', `/ingresar?desde=%2Funirme${FRAGMENT}`);
    expect(reload).toHaveBeenCalledOnce();
  });
});
