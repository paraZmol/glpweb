import { useEffect, useRef } from 'react';

/**
 * Gives the keyboard and the screen reader to the step of the order in hand ("Pedido · En
 * camino") when the button just pressed went away with the step it moved on: else the focus
 * falls to `<body>` and the next Tab starts from the top of the page. Only when the focus was
 * lost, never taken from where the person moved it; without scrolling (the order already brings
 * its top into view). On the first render only when `takesFocus` (the order was just accepted
 * here, not read on arrival).
 */
export function useStepFocus<T extends HTMLElement>(step: string, takesFocus: boolean) {
  const ref = useRef<T>(null);
  // The step the focus was last settled for: the second run of an effect leaves it alone.
  const settled = useRef<string | null>(takesFocus ? null : step);
  useEffect(() => {
    if (settled.current === step) return;
    settled.current = step;
    const isFocusLost = document.activeElement === null || document.activeElement === document.body;
    if (isFocusLost) ref.current?.focus({ preventScroll: true });
  }, [step]);
  return ref;
}
