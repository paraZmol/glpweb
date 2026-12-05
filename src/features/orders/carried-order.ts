import { useState } from 'react';

export interface CarriedState {
  /** The order the driver had in hand at the last answer, or null. */
  seen: string | null;
  /** An order that was in hand and left the driver's query: delivered, or taken away. */
  vanished: string | null;
}

/** What the driver carries after this answer of the live query (`ids` is empty with nothing). */
export function trackCarried(state: CarriedState, ids: readonly string[]): CarriedState {
  const [first] = ids;
  if (first !== undefined) return { seen: first, vanished: null };
  return state.seen === null ? state : { seen: null, vanished: state.seen };
}

/**
 * Watches the live answer of the driver's orders: `vanished` is the id of the order that was in
 * hand and is not any more (the screen then asks what happened to it). `dismiss` forgets it.
 * Pass undefined until the first answer.
 */
export function useCarriedOrder(ids: readonly string[] | undefined) {
  const [state, setState] = useState<CarriedState>({ seen: null, vanished: null });
  if (ids !== undefined) {
    const next = trackCarried(state, ids);
    // Adjusting state while rendering (React's documented pattern): no extra effect pass.
    if (next.seen !== state.seen || next.vanished !== state.vanished) setState(next);
  }
  return {
    vanished: state.vanished,
    dismiss: () => setState((current) => ({ ...current, vanished: null })),
  };
}
