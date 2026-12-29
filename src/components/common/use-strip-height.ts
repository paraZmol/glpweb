import { type RefCallback, useCallback, useEffect, useRef } from 'react';

const VARIABLE = '--offline-strip-height';

/**
 * The "Sin conexión" strip takes two lines on a narrow phone (56 px, past the 2.75 rem of
 * `--top-inset`). Its real height goes to `--offline-strip-height` on `html` while it shows, so
 * the toasts on the driver's phone come in below it, never over what it says. Put the ref on the
 * strip.
 */
export function useStripHeight<T extends HTMLElement>(): RefCallback<T> {
  const observerRef = useRef<ResizeObserver | null>(null);
  useEffect(
    () => () => {
      observerRef.current?.disconnect();
      document.documentElement.style.removeProperty(VARIABLE);
    },
    [],
  );
  return useCallback((node: T | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    const root = document.documentElement.style;
    if (!node) {
      root.removeProperty(VARIABLE);
      return;
    }
    const measure = () =>
      root.setProperty(VARIABLE, `${Math.ceil(node.getBoundingClientRect().height)}px`);
    if (typeof ResizeObserver !== 'undefined') {
      observerRef.current = new ResizeObserver(measure);
      observerRef.current.observe(node);
    }
    measure();
  }, []);
}
