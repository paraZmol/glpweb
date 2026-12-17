import type { Order } from '@/domain/orders/order';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { CancelOrder } from './cancel-order';
import { DistributorContact } from './distributor-card';
import { OrderPaid } from './order-paid';
import { RefreshLine } from './refresh-line';
import { SafetyNotice } from './complaints-notice';
import { RateOrder } from './rate-order';
import { RepeatOrderButton } from './repeat-order-button';
import { StatusTimeline } from './status-timeline';

type OrderStatusPanelProps = {
  distributor: PublicDistributor;
  /** False when the distributor stopped being listed: no phones, no "Pedir lo mismo". */
  isListed: boolean;
  order: Order;
  uid: string;
  /** When the order was last read, and whether the device is offline now. */
  seenAt: Date | null;
  isOffline: boolean;
  /** Reads the order again: after an action and when the person asks. */
  onReload: () => void;
};

/** Where the order stands and what its customer may do now: follow, cancel, rate or repeat. */
export function OrderStatusPanel({
  distributor,
  isListed,
  order,
  uid,
  seenAt,
  isOffline,
  onReload,
}: OrderStatusPanelProps) {
  const isFinal = order.status === 'delivered' || order.status === 'cancelled';
  return (
    <div className="flex flex-col gap-6">
      {order.status !== 'cancelled' && <StatusTimeline order={order} />}
      {!isFinal && <RefreshLine seenAt={seenAt} isOffline={isOffline} onReload={onReload} />}
      <DistributorContact distributor={distributor} isListed={isListed} />
      <CancelOrder distributor={distributor} order={order} uid={uid} onDone={onReload} />
      {order.status === 'delivered' && order.payment && (
        <OrderPaid payment={order.payment} currency={order.currency} name={distributor.name} />
      )}
      {/* Nobody rates its own delivery (rules, 2026-12-13): a driver who ordered for itself is not asked. */}
      {order.status === 'delivered' && order.driverUid !== uid && (
        <RateOrder
          distributorId={distributor.id}
          distributorName={distributor.name}
          order={order}
          uid={uid}
        />
      )}
      {isFinal && isListed && <RepeatOrderButton distributor={distributor} lines={order.lines} />}
      {!isFinal && <SafetyNotice />}
    </div>
  );
}
