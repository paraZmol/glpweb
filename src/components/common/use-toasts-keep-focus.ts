import { type RefObject, useEffect } from 'react';

/**
 * Sonner remembers what had the focus when the focus enters the toasts and gives it back when it
 * leaves them, or when the last toast goes. Meant for Alt+T; after a tap on a toast it gave the
 * focus back to the driver's amount on the mousedown of the next button, the bar of "Entregado"
 * unpinned under the finger and the tap was lost (field test, 2026-12-28). Focus that comes in by
 * a pointer is kept from sonner's handlers, so it has nothing to give back; by the keyboard it
 * still is. Put the ref on the toaster.
 */
export function useToastsKeepFocus(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = ref.current;
    if (!container) return undefined;
    let isByPointer = false;
    const onPointer = () => (isByPointer = true);
    const onKey = () => (isByPointer = false);
    // Captured on the way down: React, which listens above, never hears this focus.
    const onFocusIn = (event: FocusEvent) => {
      if (isByPointer) event.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    container.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
      container.removeEventListener('focusin', onFocusIn, true);
    };
  }, [ref]);
}
