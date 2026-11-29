import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/common/button';
import type { Order } from '@/domain/orders/order';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { ICON_STROKE } from '@/lib/icons';
import { CancelOrder } from './cancel-order';
import { SafetyNotice } from './complaints-notice';
import { RateOrder } from './rate-order';
import { RepeatOrderButton } from './repeat-order-button';
import { StatusTimeline } from './status-timeline';

type OrderStatusPanelProps = {
  distributor: PublicDistributor;
  order: Order;
  uid: string;
  /** Reads the order again: after an action and when the person asks. */
  onReload: () => void;
};

/** Where the order stands and what its customer may do now: follow, cancel, rate or repeat. */
export function OrderStatusPanel({ distributor, order, uid, onReload }: OrderStatusPanelProps) {
  const isFinal = order.status === 'delivered' || order.status === 'cancelled';
  return (
    <div className="flex flex-col gap-6">
      {order.status !== 'cancelled' && <StatusTimeline order={order} />}
      {!isFinal && (
        <Button variant="quiet" size="sm" className="self-start" onClick={onReload}>
          <RefreshCw aria-hidden="true" strokeWidth={ICON_STROKE} />
          Actualizar
        </Button>
      )}
      <CancelOrder distributor={distributor} order={order} uid={uid} onDone={onReload} />
      {order.status === 'delivered' && (
        <RateOrder
          distributorId={distributor.id}
          distributorName={distributor.name}
          order={order}
          uid={uid}
          onRated={onReload}
        />
      )}
      {isFinal && <RepeatOrderButton distributor={distributor} lines={order.lines} />}
      {!isFinal && <SafetyNotice />}
    </div>
  );
}
