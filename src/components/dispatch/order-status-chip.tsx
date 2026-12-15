import { StateChip, type SystemState } from '@/components/common/state-chip';
import type { OrderStatus } from '@/domain/orders/status';
import { OFFICE_STATUS_LABEL } from '@/features/orders/office-copy';

const STATE_OF: Record<OrderStatus, SystemState> = {
  pending: 'paused',
  assigned: 'busy',
  onTheWay: 'busy',
  arrived: 'busy',
  delivered: 'free',
  cancelled: 'danger',
};

type OrderStatusChipProps = {
  status: OrderStatus;
  /** A pending order that waited longer than it promised turns into an alert. */
  isLate?: boolean;
};

/** The state of an order with its glyph and its words (ui-system §5.3: never colour alone). */
export function OrderStatusChip({ status, isLate = false }: OrderStatusChipProps) {
  const isAlert = isLate && status === 'pending';
  return (
    <StateChip state={isAlert ? 'danger' : STATE_OF[status]}>
      {isAlert ? 'Atrasado' : OFFICE_STATUS_LABEL[status]}
    </StateChip>
  );
}
