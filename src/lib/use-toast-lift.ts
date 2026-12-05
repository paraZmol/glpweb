import { type RefObject, useEffect } from 'react';

/** Read by `AppToaster`: how much a bar pinned above the bottom nav lifts the toasts. */
export const TOAST_LIFT_VAR = '--toast-lift';

/**
 * While `active`, the toasts of a phone rise above the bar in `ref` (pinned to the bottom of the
 * screen) instead of being drawn over its button. Follows the bar's height; clears on unmount.
 */
export function useToastLift(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const bar = ref.current;
    const root = document.documentElement;
    if (!bar || !active) return;
    const lift = () => root.style.setProperty(TOAST_LIFT_VAR, `${bar.offsetHeight}px`);
    lift();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(lift);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(TOAST_LIFT_VAR);
    };
  }, [ref, active]);
}
