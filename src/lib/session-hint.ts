import { useSyncExternalStore } from 'react';

/**
 * Whether this tab has seen a signed-in account, for the screens that must not load Firebase to
 * know it: the failure screens travel with the first load, and a part of the app that did not
 * download may be the one that brings the session (2026-12-23). The session store keeps it up to
 * date; false until it has answered, and in a tab that never loaded it. Holds no identity.
 */
let isSignedIn = false;
const listeners = new Set<() => void>();

export function noteSignedIn(value: boolean): void {
  if (value === isSignedIn) return;
  isSignedIn = value;
  for (const notify of listeners) notify();
}

export function seemsSignedIn(): boolean {
  return isSignedIn;
}

/** Calls back whenever the answer changes; returns what stops listening. */
export function onSignedInChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * `seemsSignedIn()` for a screen: it follows the session that arrives after the screen is shown
 * (the failure screen came first, the session store answers later).
 */
export function useSeemsSignedIn(): boolean {
  return useSyncExternalStore(onSignedInChanged, seemsSignedIn, seemsSignedIn);
}
