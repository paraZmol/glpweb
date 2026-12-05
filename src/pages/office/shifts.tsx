import { useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { ErrorState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/page-header';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { useCatalog } from '@/features/catalog/use-catalog';
import { useAliveOrders } from '@/features/orders/use-orders';
import { useOpenShifts } from '@/features/shifts/use-shifts';
import { usePlantStock } from '@/features/stock/use-plant-stock';
import { usePageTitle } from '@/lib/page-title';
import { useLastReady } from '@/lib/use-last-ready';
import { useOnlineStatus } from '@/lib/use-online-status';
import { isSuspended, SuspendedNotice } from './read-only-notice';
import { ShiftsBoard, ShiftsSkeleton } from './shifts-board';

const PLAN_READ_ONLY =
  'Tu distribuidora está en solo lectura: puedes ver las jornadas, pero no aprobarlas ni rechazarlas hasta regularizar el plan.';

/**
 * `/central/jornadas` (PLAN 5.1–5.2, minimum brought forward): who asked to go out and with what
 * load, against the full cylinders at the plant. Approving takes them out of the plant stock; a
 * load the plant cannot cover says so and waits. The owner and the dispatcher only.
 */
export function ShiftsPage() {
  usePageTitle('Jornadas');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  // Why the last decision was refused: the shift may be gone from the list when it is read again.
  const [refused, setRefused] = useState<string | null>(null);
  const distributorId = current.status === 'ready' ? current.distributor.id : null;
  const shifts = useOpenShifts(distributorId);
  const orders = useAliveOrders(distributorId);
  const catalog = useCatalog(distributorId);
  const stock = usePlantStock(distributorId);
  const list = useLastReady(shifts, distributorId).data;
  const alive = useLastReady(orders, distributorId).data;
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
            setRefused(problem ?? null);
            reloadAll();
          }}
        />
      ) : (
        <ShiftsSkeleton />
      )}
    </div>
  );
}
