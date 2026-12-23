/**
 * Whether this tab has seen a signed-in account, for the screens that must not load Firebase to
 * know it: the failure screens travel with the first load, and a part of the app that did not
 * download may be the one that brings the session (2026-12-23). The session store keeps it up to
 * date; false until it has answered, and in a tab that never loaded it. Holds no identity.
 */
let isSignedIn = false;

export function noteSignedIn(value: boolean): void {
  isSignedIn = value;
}

export function seemsSignedIn(): boolean {
  return isSignedIn;
}
