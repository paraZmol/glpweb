import { type RefObject, useEffect } from 'react';

const VARIABLE = '--toasts-reach';
const SHOWN = 3; // sonner's `visibleToasts`: more than three stack out of sight

/**
 * How far the stack of toasts reaches below its own offset: the front toast and the edge of each
 * one behind it (sonner's `--gap`), measured, so a larger system text is counted as it is. It goes
 * to `--toasts-reach` on `html`, which `scroll-padding-top` adds on the driver's phone: what is
 * brought into view stops just below them, never under them nor much lower (a fixed 7 rem grew
 * with the text and pushed "No alcanza…" under the bottom bar). Put the ref on the toaster.
 */
export function useToastsReach(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = ref.current;
    if (!container) return undefined;
    const root = document.documentElement.style;
    const measure = () => {
      const list = container.querySelector<HTMLElement>('[data-sonner-toaster]');
      const count = container.querySelectorAll(
        '[data-sonner-toast]:not([data-removed="true"])',
      ).length;
      if (!list || count === 0) {
        root.removeProperty(VARIABLE);
        return;
      }
      const front = parseFloat(list.style.getPropertyValue('--front-toast-height')) || 0;
      const gap = parseFloat(list.style.getPropertyValue('--gap')) || 0;
      const reach = `${Math.ceil(front + gap * (Math.min(count, SHOWN) - 1))}px`;
      if (root.getPropertyValue(VARIABLE) !== reach) root.setProperty(VARIABLE, reach);
    };
    const observer = new MutationObserver(measure);
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'data-removed'],
    });
    measure();
    return () => {
      observer.disconnect();
      root.removeProperty(VARIABLE);
    };
  }, [ref]);
}
