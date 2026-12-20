import { useCallback, useState } from 'react';
import {
  getOrder,
  getOrderContact,
  listAliveOrders,
  listCustomerOrderContacts,
  listCustomerOrders,
  listDriverOrders,
  listOrderContacts,
  listOrderHistory,
  listPendingOrders,
  watchDriverOrders,
  watchOrder,
  watchPendingOrders,
} from '../../data/orders-repo';
import type { OrderContact } from '../../domain/orders/contact';
import type { OrderLogEntry } from '../../domain/orders/history';
import type { Order } from '../../domain/orders/order';
import { isFollowingOver } from './follow-order';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useVisibleLiveResource } from '../../lib/use-visible-live-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';

// Orders (PLAN 4.3, 4.5). Not live yet: read when the screen opens and each time the person comes
// back to it; call `reload()` after a write. The live board of the office and the driver's
// screen (4.5, phase 6) decide later what to listen to. Pass null while the distributor or the
// account is not known. `PermissionDeniedError` for an account that may not read them.

/** One order: its customer, the office, or the driver carrying it. Cost: 1 read (+1 rules). */
export function useOrder(
  d: string | null,
  orderId: string | null,
): ReloadableResource<Order | null> {
  const key = d && orderId && `order:${d}:${orderId}`;
  const order = useAsyncResource(key, () => getOrder(d ?? '', orderId ?? ''));
  useRefreshOnReturn(order.reload, key !== null);
  return order;
}

/**
 * One order of the customer followed live (PLAN 4.2; user 2026-12-06): its document is listened
 * to while the tab is visible and the order is not over, so each step the driver or the office
 * takes shows by itself. The listener stops when the order is delivered or cancelled (the last
 * copy stays), when the tab hides and when the screen leaves; on return it starts again (one
 * read). `reload()` ("Actualizar") listens again from scratch. Cost: 1 read when it starts, 1
 * per change (about 5-6 on the way to delivery) and 1 per return, plus 1 by the rules per start.
 */
export function useFollowedOrder(
  d: string | null,
  orderId: string | null,
): ReloadableResource<Order | null> {
  const key = d && orderId && `followedOrder:${d}:${orderId}`;
  const [over, setOver] = useState<{ key: string; order: Order | null } | null>(null);
  const isOver = over !== null && over.key === key;
  const live = useVisibleLiveResource<Order | null>(key && !isOver ? key : null, (emit, fail) =>
    watchOrder(
      d ?? '',
      orderId ?? '',
      (order, origin) => {
        if (isFollowingOver(order)) setOver({ key: key ?? '', order });
        emit(order, origin);
      },
      fail,
    ),
  );
  const reloadLive = live.reload;
  const reload = useCallback(() => {
    setOver(null);
    reloadLive();
  }, [reloadLive]);
  if (isOver) return { status: 'ready', data: over.order, reload };
  return { ...live, reload };
}

/** The customer's orders at a distributor, newest first. Cost: one read per order. */
export function useCustomerOrders(
  d: string | null,
  customerUid: string | null,
): ReloadableResource<Order[]> {
  const key = d && customerUid && `customerOrders:${d}:${customerUid}`;
  const orders = useAsyncResource(key, () => listCustomerOrders(d ?? '', customerUid ?? ''));
  useRefreshOnReturn(orders.reload, key !== null);
  return orders;
}

/**
 * The orders in progress, for the owner and the dispatcher. Cost: one read per order (up to
 * 50) plus 1 by the rules.
 */
export function useAliveOrders(d: string | null): ReloadableResource<Order[]> {
  const orders = useAsyncResource(d && `aliveOrders:${d}`, () => listAliveOrders(d ?? ''));
  useRefreshOnReturn(orders.reload, d !== null);
  return orders;
}

/**
 * The pending orders, newest first: what a driver on an approved shift may accept (PLAN 4.5).
 * `PermissionDeniedError` for a driver without one. Cost: one read per order (up to 50) plus 3
 * by the rules for a driver, 1 for the office.
 */
export function usePendingOrders(d: string | null): ReloadableResource<Order[]> {
  const orders = useAsyncResource(d && `pendingOrders:${d}`, () => listPendingOrders(d ?? ''));
  useRefreshOnReturn(orders.reload, d !== null);
  return orders;
}

/** The orders the driver carries now (`WITH_DRIVER`). Cost: one read per order, +1. */
export function useDriverOrders(
  d: string | null,
  driverUid: string | null,
): ReloadableResource<Order[]> {
  const key = d && driverUid && `driverOrders:${d}:${driverUid}`;
  const orders = useAsyncResource(key, () => listDriverOrders(d ?? '', driverUid ?? ''));
  useRefreshOnReturn(orders.reload, key !== null);
  return orders;
}

/**
 * `usePendingOrders` followed live while the tab is visible (PLAN 4.5): a new order, or one that
 * another driver or the office took, shows by itself. Cost on the free plan (50 000 reads a day):
 * one read per order shown when the tab opens or returns (at most 50), plus one per change
 * while it is open, plus 3 by the rules per start. A driver who looks at it 10 times an hour
 * for 10 hours with 10 orders waiting and 20 changes an hour: about 10 × 10 × (10 + 3) + 200 =
 * 1 500 reads a day (a persistent cache makes returns cheaper still). Nothing is read in the
 * background: the listener stops with the tab.
 */
export function useLivePendingOrders(d: string | null): ReloadableResource<Order[]> {
  return useVisibleLiveResource(d && `livePending:${d}`, (onData, onError) =>
    watchPendingOrders(d ?? '', onData, onError),
  );
}

/**
 * `useDriverOrders` followed live while the tab is visible: the central cancelling or
 * reassigning the order in hand reaches the driver by itself. Cost: 1 read per start or
 * return (the order in hand; none when it carries nothing), plus 1 per change, plus 1 by the
 * rules. An 8-hour shift with 20 returns and about 6 changes (steps and the office's): about
 * 40 reads a day per driver.
 */
export function useLiveDriverOrders(
  d: string | null,
  driverUid: string | null,
): ReloadableResource<Order[]> {
  const key = d && driverUid && `liveDriverOrders:${d}:${driverUid}`;
  return useVisibleLiveResource(key, (onData, onError) =>
    watchDriverOrders(d ?? '', driverUid ?? '', onData, onError),
  );
}

// Contacts (user 2026-11-22 (d)): name, phone, address and pin of an order live apart. A driver
// reads the contact only of the order it carries now (`readsContact` says who may; ask only
// then, or the rules refuse with `PermissionDeniedError`). A pending order shows its `zone` and
// `promisedMinutes` instead.

/**
 * The contact of one order: its customer, the office, or the driver carrying it now. Cost: 1
 * read, plus 1 by the rules for the office, 2 for a driver.
 */
export function useOrderContact(
  d: string | null,
  orderId: string | null,
): ReloadableResource<OrderContact | null> {
  const key = d && orderId && `orderContact:${d}:${orderId}`;
  const contact = useAsyncResource(key, () => getOrderContact(d ?? '', orderId ?? ''));
  useRefreshOnReturn(contact.reload, key !== null);
  return contact;
}

/**
 * The contacts of the orders on the office's screen, by order id (pass the ids of the orders
 * already loaded). The owner and the dispatcher only. Cost: one read per contact, plus 1 by the
 * rules per 30 orders.
 */
export function useOrderContacts(
  d: string | null,
  orderIds: readonly string[] | null,
): ReloadableResource<ReadonlyMap<string, OrderContact>> {
  const ids = orderIds ? [...orderIds].sort() : null;
  const key = d && ids && `orderContacts:${d}:${ids.join(',')}`;
  const contacts = useAsyncResource(key, async () => {
    const found = await listOrderContacts(d ?? '', ids ?? []);
    return new Map(found.map((contact) => [contact.orderId, contact]));
  });
  useRefreshOnReturn(contacts.reload, key !== null);
  return contacts;
}

/** The customer's own contacts, the same page as `useCustomerOrders`. Cost: one read each. */
export function useCustomerOrderContacts(
  d: string | null,
  customerUid: string | null,
): ReloadableResource<ReadonlyMap<string, OrderContact>> {
  const key = d && customerUid && `customerOrderContacts:${d}:${customerUid}`;
  const contacts = useAsyncResource(key, async () => {
    const found = await listCustomerOrderContacts(d ?? '', customerUid ?? '');
    return new Map(found.map((contact) => [contact.orderId, contact]));
  });
  useRefreshOnReturn(contacts.reload, key !== null);
  return contacts;
}

/**
 * The log of an order, oldest first: whoever reads its contact. Cost: one read per entry, plus 1
 * or 2 by the rules.
 */
export function useOrderHistory(
  d: string | null,
  orderId: string | null,
): ReloadableResource<OrderLogEntry[]> {
  const key = d && orderId && `orderHistory:${d}:${orderId}`;
  const history = useAsyncResource(key, () => listOrderHistory(d ?? '', orderId ?? ''));
  useRefreshOnReturn(history.reload, key !== null);
  return history;
}
