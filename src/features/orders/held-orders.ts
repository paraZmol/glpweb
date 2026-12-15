import type { Order } from '../../domain/orders/order';

// The board does not rearrange itself under the cursor of somebody who is reading an order: the
// orders that arrive meanwhile wait behind a notice until the person asks for them.

/** The orders the board draws now and how many more are waiting. */
export function splitHeld<T extends Pick<Order, 'id'>>(
  orders: readonly T[],
  shownIds: ReadonlySet<string>,
): { shown: T[]; held: number } {
  const shown = orders.filter((order) => shownIds.has(order.id));
  return { shown, held: orders.length - shown.length };
}

/** "Hay 1 pedido nuevo" / "Hay 3 pedidos nuevos". */
export function newOrdersText(count: number): string {
  return count === 1 ? 'Hay 1 pedido nuevo.' : `Hay ${count} pedidos nuevos.`;
}

export function sameIds(a: ReadonlySet<string>, orders: readonly Pick<Order, 'id'>[]): boolean {
  return a.size === orders.length && orders.every((order) => a.has(order.id));
}
