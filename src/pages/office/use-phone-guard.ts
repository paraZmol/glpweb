import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { useUnsavedWork } from '@/lib/pwa/use-unsaved-work';

/** Whether a history entry is the phone form of the board (the shape `useFormEntry` stores). */
function isPhoneEntry(state: unknown): boolean {
  const side = (state as { ordersSide?: { value?: { kind?: unknown } } } | null)?.ordersSide;
  return side?.value?.kind === 'phone';
}

/**
 * Keeps what was typed in a phone order from being lost by accident (user 2026-12-05): leaving
 * the form with something typed — another order, "Descartar", the back of the browser, another
 * screen — stops and lets the page ask "¿Descartar este pedido?". Closing the tab asks too.
 * `release()` lets the next step through without asking (the order was registered). A new
 * version of the app asks first too: the point on the map and the cylinders are no typed field.
 */
export function usePhoneGuard(isStarted: boolean) {
  useUnsavedWork(isStarted);
  const isReleased = useRef(false);
  useEffect(() => {
    // A new draft asks again.
    if (isStarted) isReleased.current = false;
  }, [isStarted]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isStarted &&
      !isReleased.current &&
      isPhoneEntry(currentLocation.state) &&
      !isPhoneEntry(nextLocation.state),
  );
  useEffect(() => {
    if (!isStarted) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isStarted]);
  return {
    isAsking: blocker.state === 'blocked',
    keep: () => blocker.state === 'blocked' && blocker.reset(),
    discard: (reset: () => void) => {
      reset();
      if (blocker.state === 'blocked') blocker.proceed();
    },
    release: () => {
      isReleased.current = true;
    },
  };
}
