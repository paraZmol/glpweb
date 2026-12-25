import { type RefCallback, useCallback, useEffect, useRef } from 'react';

const VARIABLE = '--pinned-bar-height';

/**
 * A bar pinned over the bottom of the screen (the driver's "Entregado") hides what sits under it.
 * While it is pinned (`position: sticky`) its height goes to `--pinned-bar-height` on `html`, which
 * `scroll-padding-bottom` adds: what Tab or a script brings into view stops above it (WCAG 2.4.11).
 * Put the ref on the bar; pass `isPinned` false while it follows the page (the number pad is open).
 */
export function usePinnedBarHeight<T extends HTMLElement>(isPinned: boolean): RefCallback<T> {
  const observerRef = useRef<ResizeObserver | null>(null);
  const isPinnedRef = useRef(isPinned);
  const nodeRef = useRef<T | null>(null);

  const measure = useCallback(() => {
    const node = nodeRef.current;
    const root = document.documentElement.style;
    const isSticky = node !== null && getComputedStyle(node).position === 'sticky';
    if (isPinnedRef.current && isSticky) {
      root.setProperty(VARIABLE, `${Math.ceil(node.getBoundingClientRect().height)}px`);
    } else root.removeProperty(VARIABLE);
  }, []);

  useEffect(() => {
    isPinnedRef.current = isPinned;
    measure();
  }, [isPinned, measure]);

  return useCallback(
    (node: T | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      nodeRef.current = node;
      if (node && typeof ResizeObserver !== 'undefined') {
        // Its size changes with the line that says why, and at the desktop breakpoint (static).
        observerRef.current = new ResizeObserver(measure);
        observerRef.current.observe(node);
      }
      measure();
    },
    [measure],
  );
}
