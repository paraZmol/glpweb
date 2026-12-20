import { useState } from 'react';
import type { Order } from '../../domain/orders/order';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import type { AsyncResource } from '../../lib/use-async-resource';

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
 * Whether the read of a vanished order says the central changed it: cancelled, or no longer of
 * `uid` (the rules answer that as "denied"). Delivered by the driver itself is not lost, and
 * while the read is on its way, or fails for another reason, nobody knows yet.
 */
export function isLostOrder(read: AsyncResource<Order | null>, uid: string): boolean {
  if (read.status === 'error') return read.error instanceof PermissionDeniedError;
  if (read.status !== 'ready') return false;
  return !(read.data?.status === 'delivered' && read.data.driverUid === uid);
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
