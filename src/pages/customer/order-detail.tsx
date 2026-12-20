import { useEffect } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { OfflineError, PermissionDeniedError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import {
  recallOrderDistributor,
  rememberOrderDistributor,
} from '@/features/orders/last-distributor';
import { useOrderStatusNotice } from '@/features/notices/use-notices';
import { useFollowedOrder, useOrderContact, useOrderHistory } from '@/features/orders/use-orders';
import { distributorOfLink, useDistributorLink } from '@/features/tenancy/use-distributor-link';
import { usePageTitle } from '@/lib/page-title';
import { DISTRIBUTOR_PARAM, ROUTES } from '@/lib/routes';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';
import { ErrorScreen } from '@/components/errors/error-screen';
import { Highlight } from '@/components/brand/highlight';
import { OrderDetailView } from './order-detail-view';

function Missing() {
  return (
    <ErrorScreen
      code="Error 404"
      title={
        <>
          No encontramos <Highlight>este pedido.</Highlight>
        </>
      }
      description="Puede que el enlace esté incompleto o que el pedido no sea tuyo."
      actions={
        <ButtonLink to={ROUTES.customerOrders} variant="primary" size="lg">
          Ver mis pedidos
        </ButtonLink>
      }
    />
  );
}

function Loading() {
  return (
    <LoadingRegion label="Cargando tu pedido" className="flex flex-col gap-6">
      <Bone className="h-12 w-72 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[26rem_minmax(0,1fr)]">
        <Bone className="h-72 rounded-xl" />
        <Bone className="h-96 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

/**
 * `/pedidos/{id}?d={slug}` (PLAN 4.2, 4.6): the confirmation right after ordering and the
 * tracking afterwards, read from the saved order. Reads: the distributor (2), the order (1 + 1 per change) and
 * its contact (1), plus its log (one per entry) only for a cancelled order, to read the note.
 * Followed live while the order is not over and the tab is visible (user 2026-12-06): each step
 * shows by itself; "Actualizar" is the backup. The contact does not change: read once.
 */
export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const [params] = useSearchParams();
  const slug = params.get(DISTRIBUTOR_PARAM) ?? recallOrderDistributor() ?? '';
  const justPlaced = (useLocation().state as { justPlaced?: boolean } | null)?.justPlaced === true;
  const { session } = useAccount();
  const isOnline = useOnlineStatus();
  const found = useDistributorLink(slug);
  const resolved = found.status === 'ready' ? distributorOfLink(found.data, slug) : null;
  const distributor = resolved?.distributor ?? null;
  const order = useFollowedOrder(distributor?.id ?? null, orderId);
  const contact = useOrderContact(distributor?.id ?? null, orderId);
  const key = distributor ? `${distributor.id}:${orderId}` : null;
  useOrderStatusNotice(order, key, session.uid);
  const seen = useLastSeen(order, key);
  const seenContact = useLastSeen(contact, key);
  const status = seen.data?.status;
  const log = useOrderHistory(status === 'cancelled' ? (distributor?.id ?? null) : null, orderId);
  usePageTitle('Tu pedido');
  useEffect(() => {
    if (slug) rememberOrderDistributor(slug);
  }, [slug]);

  const failed = found.status === 'error' ? found : order.status === 'error' ? order : null;
  // The rules answer "denied" for an order that is somebody else's: to the person it is the
  // same as one that does not exist, and retrying will never change it.
  if (failed?.error instanceof PermissionDeniedError) return <Missing />;
  // A failed read keeps the last copy on screen (it says so); only a first read fails the page.
  if (failed && seen.data === undefined) {
    const isOffline = !isOnline || failed.error instanceof OfflineError;
    return (
      <ErrorState
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar tu pedido.'}
        description="Vuelve a intentar en un momento."
        onRetry={failed.reload}
        error={failed.error}
        className="rounded-lg"
      />
    );
  }
  if (!slug || (found.status === 'ready' && !resolved)) return <Missing />;
  if (!distributor || seen.data === undefined) return <Loading />;
  // This screen is the customer's own. The office and the drivers can read orders of their
  // distributor (and they have their own screens for them), but here they would get the
  // customer's buttons (cancel, rate, repeat) over somebody else's order.
  if (!seen.data || seen.data.customerUid !== session.uid) return <Missing />;

  const note =
    log.status === 'ready'
      ? (log.data.find((entry) => entry.to === 'cancelled')?.note ?? null)
      : null;
  return (
    <OrderDetailView
      distributor={distributor}
      isListed={resolved?.isListed ?? true}
      order={seen.data}
      contact={seenContact.data ?? null}
      uid={session.uid}
      note={note}
      seenAt={seen.seenAt}
      isOffline={!isOnline || order.status === 'error'}
      isNew={justPlaced}
      onReload={() => {
        order.reload();
        contact.reload();
      }}
    />
  );
}
