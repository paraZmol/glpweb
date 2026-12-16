import { ArrowLeft } from 'lucide-react';
import { BrandTheme } from '@/components/brand/brand-theme';
import { TextLink } from '@/components/common/text-link';
import { OrderComplaints } from '@/components/orders/distributor-card';
import { OrderBanner } from '@/components/orders/order-banner';
import { OrderReceipt } from '@/components/orders/order-receipt';
import { OrderStatusPanel } from '@/components/orders/order-status-panel';
import { Panel } from '@/components/layout/page-header';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { cancellationNotice, estimateNotice, STATUS_COPY } from '@/features/orders/order-copy';
import { customerOrdersPath } from '@/lib/routes';

type OrderDetailViewProps = {
  distributor: PublicDistributor;
  /** False when the distributor stopped being listed: its name and phones are not shown. */
  isListed: boolean;
  order: Order;
  contact: OrderContact | null;
  uid: string;
  /** The note of the cancellation, read from the log. */
  note: string | null;
  seenAt: Date | null;
  isOffline: boolean;
  /** The screen was reached by placing the order. */
  isNew: boolean;
  onReload: () => void;
};

/**
 * The order read and ready to show: where it stands and who to call first, then what was saved
 * (docs/legal/avisos-pedidos.md §2) and where to complain.
 */
export function OrderDetailView({
  distributor,
  isListed,
  order,
  contact,
  uid,
  note,
  seenAt,
  isOffline,
  isNew,
  onReload,
}: OrderDetailViewProps) {
  const reason = order.cancellation?.reason;
  // The first thing whoever waits for the gas wants to know, until the driver is at the door.
  const isComing =
    order.status === 'pending' || order.status === 'assigned' || order.status === 'onTheWay';
  const detail = reason
    ? cancellationNotice(reason, distributor.name, note)
    : isComing
      ? estimateNotice(order.promisedMinutes)
      : undefined;
  return (
    <BrandTheme color={distributor.brandColor} className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <TextLink
          to={customerOrdersPath(distributor.slug)}
          className="inline-flex min-h-11 items-center gap-1.5 self-start"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Tus pedidos
        </TextLink>
        <OrderBanner
          isNew={isNew && order.status === 'pending'}
          headline={STATUS_COPY[order.status].headline}
          detail={detail}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[26rem_minmax(0,1fr)] lg:items-start">
        <Panel>
          <OrderStatusPanel
            distributor={distributor}
            isListed={isListed}
            order={order}
            uid={uid}
            seenAt={seenAt}
            isOffline={isOffline}
            onReload={onReload}
          />
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel>
            <OrderReceipt
              order={order}
              contact={contact}
              distributor={{
                name: distributor.name,
                yapePlinPhone: isListed ? distributor.yapePlinPhone : null,
              }}
            />
          </Panel>
          <Panel>
            <OrderComplaints distributor={distributor} isListed={isListed} />
          </Panel>
        </div>
      </div>
    </BrandTheme>
  );
}
