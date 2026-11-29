import { useParams } from 'react-router';
import { OfflineError } from '@/domain/tenancy/errors';
import { usePublicCatalog } from '@/features/catalog/use-public-catalog';
import { REFUSALS } from '@/features/orders/order-copy';
import { useDistributorBySlug } from '@/features/tenancy/use-distributor-by-slug';
import { areOrdersOpen } from '@/lib/launch-switch';
import { usePageTitle } from '@/lib/page-title';
import { useOnlineStatus } from '@/lib/use-online-status';
import { DistributorNotFound } from '../public/distributor';
import { OrderScreen } from './order-screen';
import { NothingToOrder, OrderLoadError, OrdersClosed, OrderSkeleton } from './order-states';

/** Reads the distributor and its prices (1 + 1 reads by slug, one per product on sale). */
function OrderLoader({ slug }: { slug: string }) {
  const found = useDistributorBySlug(slug);
  const distributor = found.status === 'ready' ? found.data : null;
  const catalog = usePublicCatalog(distributor?.acceptingOrders ? distributor.id : null);
  const isOnline = useOnlineStatus();
  usePageTitle('Haz tu pedido');

  const failed = found.status === 'error' ? found : catalog.status === 'error' ? catalog : null;
  if (failed) {
    const isOffline = !isOnline || failed.error instanceof OfflineError;
    return <OrderLoadError isOffline={isOffline} slug={slug} onRetry={failed.reload} />;
  }
  if (found.status !== 'ready') return <OrderSkeleton />;
  if (distributor === null) return <DistributorNotFound />;
  if (!distributor.acceptingOrders) {
    return <NothingToOrder slug={slug} text={REFUSALS.notAccepting(distributor.name)} />;
  }
  if (catalog.status !== 'ready') return <OrderSkeleton />;
  if (catalog.data.length === 0) {
    return (
      <NothingToOrder
        slug={slug}
        text={`${distributor.name} todavía no publicó sus precios. Llámala o escríbele.`}
      />
    );
  }
  return <OrderScreen distributor={distributor} products={catalog.data} />;
}

/**
 * `/d/{slug}/pedir` (PLAN 4.2). While ordering is not open (`areOrdersOpen`) the route only
 * says so: it reads nothing and shows no form, whatever the address typed.
 */
export function OrderPage() {
  const { slug = '' } = useParams();
  return areOrdersOpen() ? <OrderLoader slug={slug} /> : <OrdersClosed slug={slug} />;
}
