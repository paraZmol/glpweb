import { useMemo } from 'react';
import type { Order } from '@/domain/orders/order';
import { useCatalog } from '@/features/catalog/use-catalog';
import { useAliveOrders, useOrderContacts } from '@/features/orders/use-orders';
import { useOpenShifts } from '@/features/shifts/use-shifts';
import { useLastReady } from '@/lib/use-last-ready';
import { useNow } from '@/lib/use-now';

/**
 * Everything the board of orders needs, read for one distributor: the orders in progress, who
 * is out (the open shifts, for the names and the drivers that can take an order), the catalogue
 * (for the form of a phone order) and the contact of each order on the board. Not live: each
 * list loads when the screen opens, when the person comes back and after their own change.
 */
export function useOrdersBoard(distributorId: string | null) {
  const alive = useAliveOrders(distributorId);
  const shifts = useOpenShifts(distributorId);
  const catalog = useCatalog(distributorId);
  const orders = useLastReady(alive, distributorId);
  const ids = useMemo(() => orders.data?.map((order: Order) => order.id) ?? null, [orders.data]);
  const contacts = useOrderContacts(distributorId, ids);
  const openShifts = useLastReady(shifts, distributorId).data;
  const contactMap = useLastReady(contacts, distributorId).data;
  const driverNames = useMemo(
    () => new Map((openShifts ?? []).map((shift) => [shift.driverUid, shift.driverName])),
    [openShifts],
  );
  return {
    alive,
    orders: orders.data,
    isRefreshing: orders.isRefreshing,
    shifts: openShifts,
    shiftsFailed: shifts.status === 'error',
    products: useLastReady(catalog, distributorId).data,
    contacts: contactMap,
    contactsFailed: contacts.status === 'error',
    driverNames,
    now: useNow(),
    reload: () => {
      alive.reload();
      shifts.reload();
    },
  };
}

export type OrdersBoard = ReturnType<typeof useOrdersBoard>;
