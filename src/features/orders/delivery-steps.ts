import type { Order } from '../../domain/orders/order';
import type { OrderStatus } from '../../domain/orders/status';
import { nextStatusesFor, type OrderActor } from '../../domain/orders/transitions';

/** The changes of status the driver makes by pressing one button; "entregado" has its own form. */
export type AdvanceTo = 'onTheWay' | 'arrived';
export type DeliveryMove = AdvanceTo | 'delivered';

/** What the one big button of the order says, by where the order goes next. */
export const MOVE_LABELS: Record<DeliveryMove, string> = {
  onTheWay: 'Voy en camino',
  arrived: 'Llegué',
  delivered: 'Entregado',
};

/** Where the order stands for the driver carrying it ("Pedido · En camino"). */
export const CARRYING_LABELS: Partial<Record<OrderStatus, string>> = {
  assigned: 'Por salir',
  onTheWay: 'En camino',
  arrived: 'Llegaste',
};

export const isDeliveryMove = (status: OrderStatus): status is DeliveryMove =>
  status === 'onTheWay' || status === 'arrived' || status === 'delivered';

/**
 * The one move the driver can make on the order it carries, taken from the table of the
 * domain: the screen never repeats which status follows which. Null when it has none.
 */
export function driverMove(order: Order, actor: OrderActor): DeliveryMove | null {
  return nextStatusesFor(order, actor).find(isDeliveryMove) ?? null;
}
