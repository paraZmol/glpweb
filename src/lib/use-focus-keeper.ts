import { type FocusEvent, type RefObject, useLayoutEffect, useRef } from 'react';

/** What the keyboard stood on, by the `data-focus-key` of the control; held above the screen. */
export type FocusKeeper = { current: string | null };

const KEY = 'focusKey';

/** One keeper for a screen whose parts are replaced while it loads (hold it in the screen). */
export function useFocusKeeper(): FocusKeeper {
  return useRef<string | null>(null);
}

/**
 * Keeps the keyboard where it was when the part of the screen that holds it is replaced: a state
 * of the form that loads (skeleton, then ready) mounts the same controls again, and the browser
 * drops focus to `body`. Controls opt in with `data-focus-key`; the keeper remembers the last one
 * focused and, as the new copy mounts with focus lost, gives it back. A real blur (the person
 * went elsewhere) forgets it; a control that was removed does not.
 */
export function useKeepFocus<T extends HTMLElement>(keeper: FocusKeeper) {
  const root = useRef<T>(null);
  useLayoutEffect(() => {
    const key = keeper.current;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (!key || !lost) return;
    root.current
      ?.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`)
      ?.focus({ preventScroll: true });
    // Once, when this copy of the screen mounts.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handlers = {
    onFocus: (event: FocusEvent) => {
      const key = (event.target as HTMLElement).closest<HTMLElement>('[data-focus-key]')?.dataset[
        KEY
      ];
      if (key) keeper.current = key;
    },
    onBlur: (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      // After the commit: a control that is gone was replaced, one still there was left.
      setTimeout(() => {
        if (target.isConnected && target.dataset[KEY] === keeper.current) keeper.current = null;
      }, 0);
    },
  };
  return { root: root as RefObject<T | null>, ...handlers };
}
