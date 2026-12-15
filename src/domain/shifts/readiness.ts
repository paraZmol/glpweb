import type { DriverReadiness } from '../orders/guards';
import type { OrderLine } from '../orders/lines';
import type { Order } from '../orders/order';
import { isWithDriver } from '../orders/status';
import { loadLeft } from './load';
import type { Shift } from './shift';
import { deliveredByProduct } from './sold-load';
import { takesOrders } from './status';

/**
 * Whether the driver is still carrying the last order given to its shift: that order is in
 * `WITH_DRIVER` and still names it (`arrived` included: glp-domain §6.7). Delivering,
 * cancelling, taking the driver off or reassigning frees it without touching the shift.
 */
export function isCarrying(
  driverUid: string,
  currentOrder: Pick<Order, 'driverUid' | 'status'> | null,
): boolean {
  return (
    currentOrder !== null &&
    currentOrder.driverUid === driverUid &&
    isWithDriver(currentOrder.status)
  );
}

export interface ReadinessInput {
  driverUid: string;
  /** The shift its pointer names; null when it never opened one. */
  shift: Shift | null;
  /** The order `shift.currentOrderId` names, read with the shift; null for none. */
  currentOrder: Pick<Order, 'driverUid' | 'status'> | null;
  /**
   * The lines of the orders it delivered in this shift: only read for a shift older than its
   * delivery counter (`soldLoad` null); pass `[]` otherwise.
   */
  deliveredLines: readonly Pick<OrderLine, 'productId' | 'quantity'>[];
}

/**
 * What decides whether a driver can take an order (glp-domain §1): its shift approved, no order
 * in `WITH_DRIVER`, and what it still carries (approved load − delivered: the shift's counter
 * `soldLoad`, PLAN 5.4, or the delivered lines of an older shift). The repository reads the
 * shift in the transaction that gives the order.
 */
export function driverReadiness(input: ReadinessInput): DriverReadiness {
  const { shift, driverUid } = input;
  const onShift = shift !== null && shift.driverUid === driverUid && takesOrders(shift.status);
  return {
    shiftId: onShift ? shift.id : null,
    shiftApproved: onShift,
    hasOrderWithDriver: isCarrying(driverUid, input.currentOrder),
    fullByProduct: onShift
      ? loadLeft(shift.approvedLoad ?? {}, deliveredByProduct(shift.soldLoad, input.deliveredLines))
      : {},
  };
}
