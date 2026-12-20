import { useEffect, useRef, useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { ErrorState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/page-header';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { useCatalog } from '@/features/catalog/use-catalog';
import { RefreshLine } from '@/components/orders/refresh-line';
import { useLiveAliveOrders } from '@/features/orders/use-live-orders';
import { useLiveOpenShifts } from '@/features/shifts/use-live-shifts';
import { useOfficeNotices } from '@/features/notices/use-notices';
import { useSettledShifts } from '@/features/shifts/use-shifts';
import { usePlantStock } from '@/features/stock/use-plant-stock';
import { usePageTitle } from '@/lib/page-title';
import { useLastReady } from '@/lib/use-last-ready';
import { useLastSeen } from '@/lib/use-last-seen';
import { useNow } from '@/lib/use-now';
import { useSyncedAt } from '@/lib/use-synced-at';
import { useOnlineStatus } from '@/lib/use-online-status';
import { isSuspended, SuspendedNotice } from './read-only-notice';
import { SettledShifts } from './settled-shifts';
import { ShiftsBoard, ShiftsSkeleton } from './shifts-board';

const PLAN_READ_ONLY =
  'Tu distribuidora está en solo lectura: puedes ver las jornadas, pero no aprobarlas ni rechazarlas hasta regularizar el plan.';

/**
 * `/central/jornadas` (PLAN 5.1–5.2, minimum brought forward): who asked to go out and with what
 * load, against the full cylinders at the plant. Approving takes them out of the plant stock; a
 * load the plant cannot cover says so and waits. The owner and the dispatcher only. The list of
 * shifts and the orders in progress are live while the tab is visible (one listener on each
 * filtered, limited query): a request or a decision of somebody else shows by itself. The stock
 * of the plant is read again when the set of approved shifts changes.
 */
export function ShiftsPage() {
  usePageTitle('Jornadas');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  // Why the last decision was refused: the shift may be gone from the list when it is read again.
  const [refused, setRefused] = useState<string | null>(null);
  const distributorId = current.status === 'ready' ? current.distributor.id : null;
  const shifts = useLiveOpenShifts(distributorId);
  const orders = useLiveAliveOrders(distributorId);
  useOfficeNotices({ distributorId, uid: session.uid, orders, shifts });
  const catalog = useCatalog(distributorId);
  const stock = usePlantStock(distributorId);
  const settled = useSettledShifts(distributorId);
  const settledList = useLastSeen(settled, distributorId).data ?? null;
  const list = useLastSeen(shifts, distributorId).data ?? null;
  const alive = useLastSeen(orders, distributorId).data ?? null;
  const now = useNow();
  const isSynced = shifts.status === 'ready' && orders.status === 'ready' && isOnline;
  const seenAt = useSyncedAt(isSynced, now);
  const approvedKey =
    list
      ?.filter((shift) => shift.status !== 'requested')
      .map((shift) => shift.id)
      .sort()
      .join(',') ?? null;
  const lastApproved = useRef<string | null>(null);
  const reloadStock = stock.reload;
  const reloadSettled = settled.reload;
  useEffect(() => {
    // Somebody (this person or another) let a shift out or closed one: the plant holds other
    // numbers, and a shift that left the open ones may be settled.
    if (lastApproved.current !== null && lastApproved.current !== approvedKey) {
      reloadStock();
      reloadSettled();
    }
    lastApproved.current = approvedKey;
  }, [approvedKey, reloadStock, reloadSettled]);
  const products = useLastReady(catalog, distributorId).data;
  const plant = useLastReady(stock, distributorId).data;
  if (current.status !== 'ready') return <ShiftsSkeleton />;

  const { distributor, membership, isWritable } = current;
  const failed = [shifts, catalog, stock].find((resource) => resource.status === 'error');
  const reloadAll = () => {
    shifts.reload();
    orders.reload();
    stock.reload();
    catalog.reload();
    settled.reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        dense
        title="Jornadas."
        lead="Quién pide salir, con qué carga y cuántos llenos hay en planta. Al aprobar, la carga sale del stock."
      />
      {!isWritable && (
        <InlineAlert tone="info">
          {isSuspended(distributor.status) ? <SuspendedNotice /> : PLAN_READ_ONLY}
        </InlineAlert>
      )}
      {refused && <InlineAlert tone="error">{refused}</InlineAlert>}
      <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={reloadAll} />
      {failed && !(list && products && plant) ? (
        <ErrorState
          title={isOnline ? 'No pudimos cargar las jornadas.' : 'Sin conexión.'}
          description={
            !isOnline || (failed.status === 'error' && failed.error instanceof OfflineError)
              ? 'Para ver las jornadas necesitas internet. Vuelve a intentar cuando regrese la señal.'
              : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
          }
          onRetry={reloadAll}
          className="rounded-lg"
        />
      ) : list && products && plant ? (
        <ShiftsBoard
          distributorId={distributor.id}
          actor={{ uid: session.uid, role: membership.role }}
          shifts={list}
          orders={alive ?? []}
          products={products}
          stock={plant}
          canDecide={isWritable}
          onDecided={(problem) => {
            // The lists listen; only the numbers of the plant are read again after a refusal.
            setRefused(problem ?? null);
            if (problem) stock.reload();
          }}
        />
      ) : (
        <ShiftsSkeleton />
      )}
      <SettledShifts
        resource={settled}
        shifts={settledList}
        isOwner={membership.role === 'owner'}
      />
    </div>
  );
}
