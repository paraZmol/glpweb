import { useState } from 'react';
import type { Order } from '@/domain/orders/order';
import { sameIds, splitHeld } from '@/features/orders/held-orders';

/**
 * What the board draws: all the orders, except that while `isHolding` (an order is open) the
 * ones that were not there before wait and are only counted. `show()` lets them in; `accept(id)`
 * lets in the order the person took or registered themself, also before the list brings it.
 * Orders that change or leave always apply.
 */
export function useHeldOrders(orders: readonly Order[] | null, isHolding: boolean) {
  // The ids the board drew last; null until the first list arrives.
  const [drawn, setDrawn] = useState<ReadonlySet<string> | null>(null);
  // Orders of the person's own hand. Apart from `drawn`, which the list resets: the order just
  // registered is not in the list yet when the page re-renders with the form still open.
  const [own, setOwn] = useState<ReadonlySet<string>>(() => new Set());
  if (orders && (drawn === null || (!isHolding && !sameIds(drawn, orders)))) {
    // Adjusting state while rendering (React's documented pattern): no extra effect pass.
    setDrawn(new Set(orders.map((order) => order.id)));
  }
  const visible = new Set([...(drawn ?? []), ...own]);
  const { shown, held } = orders ? splitHeld(orders, visible) : { shown: null, held: 0 };
  return {
    shown,
    held,
    show: () => orders && setDrawn(new Set(orders.map((order) => order.id))),
    accept: (id: string) => setOwn((current) => new Set([...current, id])),
  };
}
