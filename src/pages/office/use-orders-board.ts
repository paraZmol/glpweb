import { useEffect, useMemo, useState } from 'react';
import type { Order } from '@/domain/orders/order';
import { useCatalog } from '@/features/catalog/use-catalog';
import { useIncrementalContacts, useLiveAliveOrders } from '@/features/orders/use-live-orders';
import { useLiveOpenShifts } from '@/features/shifts/use-live-shifts';
import { useLastReady } from '@/lib/use-last-ready';
import { useLastSeen } from '@/lib/use-last-seen';
import { useNow } from '@/lib/use-now';
import { useOnlineStatus } from '@/lib/use-online-status';
import { useSyncedAt } from '@/lib/use-synced-at';

/** How long a just-placed order may take to show on the list before it counts as gone. */
const PLACED_WAIT_MS = 8_000;

/**
 * Everything the board of orders needs, read for one distributor: the orders in progress and the
 * open shifts (who is out: the names and the drivers that can take an order), both LIVE while
 * the tab is visible (one listener each on its filtered, limited query), the catalogue (for the
 * form of a phone order) and the contact of each order, read once when the order first appears.
 * Estimated cost with the office open all day: PLAN §11 (2026-12-05).
 */
export function useOrdersBoard(distributorId: string | null) {
  const alive = useLiveAliveOrders(distributorId);
  const shifts = useLiveOpenShifts(distributorId);
  const catalog = useCatalog(distributorId);
  const isOnline = useOnlineStatus();
  const now = useNow();
  const orders = useLastSeen(alive, distributorId).data ?? null;
  const openShifts = useLastSeen(shifts, distributorId).data ?? null;
  const ids = useMemo(() => orders?.map((order: Order) => order.id) ?? null, [orders]);
  const contacts = useIncrementalContacts(distributorId, ids);
  // The order the person just took: the list shows it a moment later, not "gone".
  const [placedId, setPlacedId] = useState<string | null>(null);
  if (placedId !== null && orders?.some((order) => order.id === placedId)) {
    // It arrived: from now on, if it is not on the list it is gone, not late.
    setPlacedId(null);
  }
  useEffect(() => {
    if (placedId === null) return undefined;
    const timer = setTimeout(() => setPlacedId(null), PLACED_WAIT_MS);
    return () => clearTimeout(timer);
  }, [placedId]);
  const isWaitingForPlaced = placedId !== null;
  const driverNames = useMemo(
    () => new Map((openShifts ?? []).map((shift) => [shift.driverUid, shift.driverName])),
    [openShifts],
  );
  return {
    alive,
    orders,
    isRefreshing: isWaitingForPlaced,
    waitFor: setPlacedId,
    liveShifts: shifts,
    shifts: openShifts,
    shiftsFailed: shifts.status === 'error',
    products: useLastReady(catalog, distributorId).data,
    contacts: contacts.contacts,
    contactsFailed: contacts.hasFailed,
    driverNames,
    now,
    seenAt: useSyncedAt(alive.status === 'ready' && shifts.status === 'ready' && isOnline, now),
    reload: () => {
      alive.reload();
      shifts.reload();
      contacts.retry();
    },
  };
}

export type OrdersBoard = ReturnType<typeof useOrdersBoard>;
