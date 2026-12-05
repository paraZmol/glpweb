import { useState } from 'react';
import type { Order } from '@/domain/orders/order';
import { sameIds, splitHeld } from '@/features/orders/held-orders';

/**
 * What the board draws: all the orders, except that while `isHolding` (an order is open) the
 * ones that were not there before wait and are only counted. `show()` lets them in; `accept(id)`
 * lets in the order the person took themself. Orders that change or leave always apply.
 */
export function useHeldOrders(orders: readonly Order[] | null, isHolding: boolean) {
  // The ids the board drew last; null until the first list arrives.
  const [drawn, setDrawn] = useState<ReadonlySet<string> | null>(null);
  // The orders the person took themself: kept apart, because the board may redraw with the old
  // list (the new order has not reached the listener yet) and would forget them.
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  if (orders && (drawn === null || (!isHolding && !sameIds(drawn, orders)))) {
    // Adjusting state while rendering (React's documented pattern): no extra effect pass.
    setDrawn(new Set(orders.map((order) => order.id)));
  }
  const { shown, held } = orders
    ? splitHeld(orders, new Set([...(drawn ?? []), ...taken]))
    : { shown: null, held: 0 };
  return {
    shown,
    held,
    show: () => orders && setDrawn(new Set(orders.map((order) => order.id))),
    accept: (id: string) => setTaken((current) => new Set([...current, id])),
  };
}
