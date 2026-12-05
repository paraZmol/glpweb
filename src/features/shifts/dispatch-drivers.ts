import type { Order } from '../../domain/orders/order';
import { cylindersByProduct } from '../../domain/orders/lines';
import { isCarrying } from '../../domain/shifts/readiness';
import type { Shift } from '../../domain/shifts/shift';
import { takesOrders } from '../../domain/shifts/status';
import { loadLines } from '../../domain/shifts/load';

// Who the central may give an order to (PLAN 4.5): a driver whose shift is approved. Whether it
// is busy follows glp-domain §1: it carries the last order of its shift while that order is with
// it. The repository judges again, in its transaction, with what the driver delivered meanwhile.

export interface DriverOption {
  driverUid: string;
  driverName: string;
  shiftId: string;
  vehicleName: string;
  /** Full cylinders the approved load holds. */
  loadCylinders: number;
  /** The order it carries now, or null when it is free. */
  carrying: string | null;
  /** False when the approved load cannot cover the whole order that is being given. */
  covers: boolean;
}

/**
 * The drivers on an approved shift, free ones first. `orders` are the ones in progress;
 * `forOrder` is the order about to be given, to say who could not carry it.
 */
export function driverOptions(
  shifts: readonly Shift[],
  orders: readonly Order[],
  forOrder?: Pick<Order, 'lines'>,
): DriverOption[] {
  return shifts
    .filter((shift) => takesOrders(shift.status))
    .map((shift) => {
      const current = orders.find((order) => order.id === shift.currentOrderId) ?? null;
      return {
        driverUid: shift.driverUid,
        driverName: shift.driverName,
        shiftId: shift.id,
        vehicleName: shift.vehicle.name,
        loadCylinders: loadLines(shift.approvedLoad ?? {}).reduce((s, l) => s + l.quantity, 0),
        carrying: isCarrying(shift.driverUid, current) ? shift.currentOrderId : null,
        covers: forOrder ? loadCovers(shift, forOrder) : true,
      };
    })
    .sort((a, b) => Number(a.carrying !== null) - Number(b.carrying !== null));
}

/** Whether the approved load of the driver covers every product of the whole order, before any delivery. */
export function loadCovers(shift: Pick<Shift, 'approvedLoad'>, order: Pick<Order, 'lines'>) {
  const load = shift.approvedLoad ?? {};
  return [...cylindersByProduct(order.lines)].every(
    ([id, quantity]) => (load[id] ?? 0) >= quantity,
  );
}
