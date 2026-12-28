import { leadsTo } from './routes';

/** What `dropAddressFragment` touches: the address bar and the session history entry. */
export type AddressBar = {
  location: Pick<Location, 'pathname' | 'search' | 'hash'>;
  history: Pick<History, 'state' | 'replaceState'>;
};

/**
 * Takes the fragment (`#…`) out of the address bar without a navigation and without touching
 * the state of the history entry the router keeps there. For a secret that came in the
 * fragment (an invitation code, PLAN §11 2026-10-16): once the page holds it in memory, it no
 * longer shows on screen, in a screenshot or in a link copied from the bar.
 */
export function dropAddressFragment(bar: AddressBar = window): void {
  if (bar.location.hash === '') return;
  bar.history.replaceState(bar.history.state, '', bar.location.pathname + bar.location.search);
}

/** The fragment a reload by the app must put back first; in memory only, never stored. */
let fragmentForReload = '';

/**
 * While a page holds a secret fragment it took out of the address bar, a reload the app starts
 * ("Actualizar" of a new version) puts it back just before, so the page that loads finds it
 * again (role-walker, 2026-12-23). Returns the function that forgets it, for the page to call
 * when it goes.
 */
export function keepFragmentOnReload(hash: string): () => void {
  fragmentForReload = hash;
  return () => {
    if (fragmentForReload === hash) fragmentForReload = '';
  };
}

/**
 * The fragment a reload would put back right now. For a reload that comes later, after the page
 * that holds it may have gone (a session lost in another tab: the guard takes the page down while
 * the sign-in screen is still downloading, and the address has no fragment yet).
 */
export function heldFragment(): string {
  return fragmentForReload;
}

/**
 * `location.reload()`, with the fragment kept by `keepFragmentOnReload` (or `fragment`, read
 * earlier with `heldFragment`) back in the address.
 */
export function reloadKeepingFragment(
  bar: AddressBar & { location: Pick<Location, 'reload'> } = window,
  fragment: string = fragmentForReload,
): void {
  if (fragment !== '' && bar.location.hash === '') {
    const { pathname, search } = bar.location;
    bar.history.replaceState(bar.history.state, '', pathname + search + fragment);
  }
  bar.location.reload();
}

/**
 * `reloadKeepingFragment` with a fragment read earlier for the page `target`: put back only while
 * the address is still that page or the sign-in on its way there. The reload can come seconds
 * later and the person may have gone elsewhere meanwhile (security-auditor, 2026-12-28).
 */
export function reloadKeepingFragmentFor(
  target: string,
  fragment: string,
  bar: AddressBar & { location: Pick<Location, 'reload'> } = window,
): void {
  reloadKeepingFragment(bar, leadsTo(target, bar.location) ? fragment : '');
}
