import type { OrderLogEntry } from '../../domain/orders/history';
import type { OrderStatus } from '../../domain/orders/status';
import type { OrderActorRole } from '../../domain/orders/transitions';
import { CANCEL_REASON_LABELS } from './order-messages';

/** How the central calls each status: the work to do, not the customer's headline. */
export const OFFICE_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Por asignar',
  assigned: 'Con repartidor',
  onTheWay: 'En camino',
  arrived: 'Llegó',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

/** Who did something, as the log says it. */
export const ACTOR_LABELS: Record<OrderActorRole, string> = {
  customer: 'Cliente',
  owner: 'Titular',
  dispatcher: 'Central',
  driver: 'Reparto',
};

const SOMEONE = 'otra persona';

/**
 * One line of the log of an order, in words: what happened, with the driver named when the
 * entry moved one. `driverNames` is by uid; a driver nobody knows any more reads "otra persona".
 */
export function describeLogEntry(
  entry: OrderLogEntry,
  driverNames: ReadonlyMap<string, string>,
): string {
  const nameOf = (uid: string | null) => (uid && driverNames.get(uid)) || SOMEONE;
  if (entry.from === null) return 'Pedido registrado';
  if (entry.to === 'cancelled') {
    const reason = entry.reason ? CANCEL_REASON_LABELS[entry.reason] : 'Sin motivo';
    return `Cancelado. ${reason}`;
  }
  if (entry.to === 'pending') return `Se retiró a ${nameOf(entry.previousDriverUid)}`;
  if (entry.to === 'assigned') {
    return entry.previousDriverUid
      ? `Pasó de ${nameOf(entry.previousDriverUid)} a ${nameOf(entry.driverUid)}`
      : `Asignado a ${nameOf(entry.driverUid)}`;
  }
  return OFFICE_STATUS_LABEL[entry.to];
}
