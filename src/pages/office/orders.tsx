import { Phone } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { BlockedAccountsList } from '@/components/dispatch/blocked-accounts-list';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { RefreshLine } from '@/components/orders/refresh-line';
import { PageHeader } from '@/components/layout/page-header';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { ICON_STROKE } from '@/lib/icons';
import { usePageTitle } from '@/lib/page-title';
import { useOnlineStatus } from '@/lib/use-online-status';
import { usePhoneDraft } from '@/features/orders/use-phone-order';
import { OrdersBody } from './orders-body';
import { OrdersTabs, type OrdersTab } from './orders-tabs';
import type { SideView } from './orders-side';
import { isSuspended, SuspendedNotice } from './read-only-notice';
import { useFormEntry } from './use-form-entry';
import { useHeldOrders } from './use-held-orders';
import { useOrdersBoard } from './use-orders-board';
import { usePhoneGuard } from './use-phone-guard';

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
 * order of a call and lists the accounts blocked from the app. The board is live while the tab
 * is visible. The owner and the dispatcher only; a read-only distributor shows it all without a
 * control to change anything (blocking an account is still allowed).
 */
export function OrdersPage() {
  usePageTitle('Pedidos');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const distributorId = current.status === 'ready' ? current.distributor.id : null;
  const board = useOrdersBoard(distributorId);
  const [tab, setTab] = useState<OrdersTab>('orders');
  // The order or the phone form is a step of the history: "back" closes it, and opening another
  // replaces it instead of piling steps up.
  const entry = useFormEntry('ordersSide', distributorId);
  const view = viewOf(entry.value);
  // The phone order is a draft of the page: it survives opening another order until discarded.
  const draft = usePhoneDraft();
  const guard = usePhoneGuard(draft.isStarted);
  const held = useHeldOrders(board.orders, view?.kind === 'order');
  if (current.status !== 'ready') return <OrdersPageSkeleton />;

  const { distributor, membership, isWritable } = current;
  const actor = { uid: session.uid, role: membership.role };
  const open = (next: SideView) => {
    setTab('orders');
    entry.open(next);
  };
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
      {guard.isAsking && (
        <ConfirmPanel
          title="¿Descartar este pedido?"
          actions={
            <>
              <Button variant="line" onClick={guard.keep}>
                Seguir con el pedido
              </Button>
              <Button variant="ink" onClick={() => guard.discard(draft.reset)}>
                Descartar
              </Button>
            </>
          }
        >
          <p className="mt-1 text-sm text-muted-foreground">
            Lo que escribiste del pedido por teléfono se pierde.
          </p>
        </ConfirmPanel>
      )}
      <OrdersTabs value={tab} onChange={setTab} />
      {tab === 'blocked' ? (
        <BlockedAccountsList distributorId={distributor.id} actor={actor} canWrite={isWritable} />
      ) : hasFailed ? (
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
        <>
          <RefreshLine seenAt={board.seenAt} isOffline={!isOnline} onReload={board.reload} />
          <OrdersBody
            distributor={distributor}
            actor={actor}
            canWrite={isWritable}
            board={board}
            draft={draft}
            view={view}
            shown={held.shown}
            held={held.held}
            onShowHeld={held.show}
            onOpen={open}
            onClose={entry.close}
            onPlaced={(orderId) => {
              guard.release();
              draft.reset();
              board.waitFor(orderId);
              held.accept(orderId);
            }}
          />
        </>
      )}
    </div>
  );
}
