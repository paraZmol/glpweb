import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { BrandTheme } from '@/components/brand/brand-theme';
import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { TextLink } from '@/components/common/text-link';
import { DistributorCard } from '@/components/orders/distributor-card';
import { OrderBanner } from '@/components/orders/order-banner';
import { OrderReceipt } from '@/components/orders/order-receipt';
import { OrderStatusPanel } from '@/components/orders/order-status-panel';
import { PageHeader, Panel } from '@/components/layout/page-header';
import { OfflineError, PermissionDeniedError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import {
  recallOrderDistributor,
  rememberOrderDistributor,
} from '@/features/orders/last-distributor';
import { cancellationNotice, STATUS_COPY } from '@/features/orders/order-copy';
import { useOrder, useOrderContact, useOrderHistory } from '@/features/orders/use-orders';
import { useDistributorBySlug } from '@/features/tenancy/use-distributor-by-slug';
import { usePageTitle } from '@/lib/page-title';
import { customerOrdersPath, DISTRIBUTOR_PARAM, ROUTES } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';

function Missing() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="No encontramos este pedido."
        lead="Puede que el enlace esté incompleto o que el pedido no sea tuyo."
      />
      <ButtonLink to={ROUTES.customerOrders} variant="ink" className="self-start">
        Ver mis pedidos
      </ButtonLink>
    </div>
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
 * tracking afterwards, read from the saved order. Reads: the distributor (2), the order (1) and
 * its contact (1), plus its log (one per entry) only for a cancelled order, to read the note.
 * Not live: it is read again on coming back to the tab and with "Actualizar".
 */
export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const [params] = useSearchParams();
  const slug = params.get(DISTRIBUTOR_PARAM) ?? recallOrderDistributor() ?? '';
  const justPlaced = (useLocation().state as { justPlaced?: boolean } | null)?.justPlaced === true;
  const { session } = useAccount();
  const isOnline = useOnlineStatus();
  const found = useDistributorBySlug(slug);
  const distributor = found.status === 'ready' ? found.data : null;
  const order = useOrder(distributor?.id ?? null, orderId);
  const contact = useOrderContact(distributor?.id ?? null, orderId);
  const status = order.status === 'ready' ? order.data?.status : undefined;
  const log = useOrderHistory(status === 'cancelled' ? (distributor?.id ?? null) : null, orderId);
  usePageTitle('Tu pedido');
  useEffect(() => {
    if (slug) rememberOrderDistributor(slug);
  }, [slug]);

  const failed = found.status === 'error' ? found : order.status === 'error' ? order : null;
  // The rules answer "denied" for an order that is somebody else's: to the person it is the
  // same as one that does not exist, and retrying will never change it.
  if (failed?.error instanceof PermissionDeniedError) return <Missing />;
  if (failed) {
    const isOffline = !isOnline || failed.error instanceof OfflineError;
    return (
      <ErrorState
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar tu pedido.'}
        description="Vuelve a intentar en un momento."
        onRetry={failed.reload}
        className="rounded-lg"
      />
    );
  }
  if (!slug || (found.status === 'ready' && !distributor)) return <Missing />;
  if (!distributor || order.status !== 'ready') return <Loading />;
  // This screen is the customer's own. The office and the drivers can read orders of their
  // distributor (and they have their own screens for them), but here they would get the
  // customer's buttons (cancel, rate, repeat) over somebody else's order.
  if (!order.data || order.data.customerUid !== session.uid) return <Missing />;

  const { data: current } = order;
  const note =
    log.status === 'ready'
      ? (log.data.find((entry) => entry.to === 'cancelled')?.note ?? null)
      : null;
  const reason = current.cancellation?.reason;
  const reload = () => {
    order.reload();
    contact.reload();
  };
  return (
    <BrandTheme color={distributor.brandColor} className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <TextLink
          to={customerOrdersPath(slug)}
          className="inline-flex items-center gap-1.5 self-start"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Tus pedidos
        </TextLink>
        <OrderBanner
          isNew={justPlaced && current.status === 'pending'}
          headline={STATUS_COPY[current.status].headline}
          detail={reason ? cancellationNotice(reason, distributor.name, note) : undefined}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[26rem_minmax(0,1fr)] lg:items-start">
        <Panel>
          <OrderStatusPanel
            distributor={distributor}
            order={current}
            uid={session.uid}
            onReload={reload}
          />
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel>
            <OrderReceipt
              order={current}
              contact={contact.status === 'ready' ? contact.data : null}
              distributor={distributor}
            />
          </Panel>
          <Panel>
            <DistributorCard distributor={distributor} />
          </Panel>
        </div>
      </div>
    </BrandTheme>
  );
}
