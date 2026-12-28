import { useEffect, useRef } from 'react';

/**
 * Takes the toasts out of the Tab order, leaving their buttons in it. Sonner gives each toast
 * `tabindex="0"` at the very end of the page, while it is drawn over the top or the bottom of the
 * screen: Tab after the last link of the bottom bar jumped up to the toasts, and leaving them sent
 * the focus back where it came from, round and round until they faded. What they say is already
 * read out (`aria-live`); "Entendido" or "Salir igual" stay reachable, and Alt+T still opens the
 * list. Returns the ref for the toaster's container.
 */
export function useToastsOffTheTabKey<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const container = ref.current;
    if (!container) return undefined;
    const settle = () =>
      container
        .querySelectorAll<HTMLElement>('[data-sonner-toast][tabindex="0"]')
        .forEach((toast) => (toast.tabIndex = -1));
    const observer = new MutationObserver(settle);
    observer.observe(container, { childList: true, subtree: true });
    settle();
    return () => observer.disconnect();
  }, []);
  return ref;
}
