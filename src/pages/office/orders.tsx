import { Phone } from 'lucide-react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { OrderBoard, OrderBoardSkeleton } from '@/components/dispatch/order-board';
import { PageHeader } from '@/components/layout/page-header';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { ICON_STROKE } from '@/lib/icons';
import { usePageTitle } from '@/lib/page-title';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';
import { OrdersSide, type SideView } from './orders-side';
import { isSuspended, SuspendedNotice } from './read-only-notice';
import { useFormEntry } from './use-form-entry';
import { useOrdersBoard } from './use-orders-board';

const PLAN_READ_ONLY =
  'Tu distribuidora está en solo lectura: puedes ver los pedidos, pero no tomar ni cambiar ninguno hasta regularizar el plan.';

function OrdersPageSkeleton() {
  return (
    <LoadingRegion label="Cargando los pedidos" className="flex flex-col gap-6">
      <Bone className="h-8 w-56" />
      <Bone className="h-96 rounded-lg" />
    </LoadingRegion>
  );
}

/** What the open step of the history says is on the right, distrusting what it holds. */
function viewOf(value: unknown): SideView {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id } = value as { kind?: unknown; id?: unknown };
  if (kind === 'phone') return { kind };
  return kind === 'order' && typeof id === 'string' ? { kind, id } : null;
}

/**
 * `/central/pedidos` (PLAN 4.4, 4.5): the orders in progress by state, with how long each has
 * waited against what it promised, and the order that is open beside them: contact, products,
 * log, and assigning, passing it to another driver or cancelling it. The same screen takes the
 * order of a call. The owner and the dispatcher only; a read-only distributor shows it all
 * without a control to change anything.
 */
export function OrdersPage() {
  usePageTitle('Pedidos');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const distributorId = current.status === 'ready' ? current.distributor.id : null;
  const board = useOrdersBoard(distributorId);
  // The order or the phone form is a step of the history: "back" closes it, and opening another
  // replaces it instead of piling steps up.
  const entry = useFormEntry('ordersSide', distributorId);
  if (current.status !== 'ready') return <OrdersPageSkeleton />;

  const { distributor, membership, isWritable } = current;
  const actor = { uid: session.uid, role: membership.role };
  const view = viewOf(entry.value);
  const open = (next: SideView) => entry.open(next);
  const hasFailed = board.alive.status === 'error' && !board.orders;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        dense
        title="Pedidos."
        lead="Lo que está en curso, del más antiguo al más nuevo, y cuánto lleva esperando cada uno."
        aside={
          isWritable &&
          view?.kind !== 'phone' && (
            <Button onClick={() => open({ kind: 'phone' })} disabled={!isOnline}>
              <Phone aria-hidden="true" strokeWidth={ICON_STROKE} />
              Pedido por teléfono
            </Button>
          )
        }
      />
      {!isWritable && (
        <InlineAlert tone="info">
          {isSuspended(distributor.status) ? <SuspendedNotice /> : PLAN_READ_ONLY}
        </InlineAlert>
      )}
      {hasFailed ? (
        <ErrorState
          title={isOnline ? 'No pudimos cargar los pedidos.' : 'Sin conexión.'}
          description={
            !isOnline ||
            (board.alive.status === 'error' && board.alive.error instanceof OfflineError)
              ? 'Para ver los pedidos necesitas internet. Vuelve a intentar cuando regrese la señal.'
              : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
          }
          onRetry={board.reload}
          className="rounded-lg"
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_28rem]">
          <div className={cn(view && 'max-lg:hidden')}>
            {board.orders ? (
              <OrderBoard
                orders={board.orders}
                contacts={board.contacts ?? new Map()}
                driverNames={board.driverNames}
                now={board.now}
                selectedId={view?.kind === 'order' ? view.id : null}
                onSelect={(id) => open({ kind: 'order', id })}
                emptyAction={
                  isWritable && (
                    <Button variant="line" onClick={() => open({ kind: 'phone' })}>
                      Tomar un pedido por teléfono
                    </Button>
                  )
                }
              />
            ) : (
              <OrderBoardSkeleton />
            )}
          </div>
          <div className="lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)]">
            <OrdersSide
              distributor={distributor}
              actor={actor}
              canWrite={isWritable}
              board={board}
              view={view}
              onOpen={open}
              onClose={entry.close}
            />
          </div>
        </div>
      )}
    </div>
  );
}
