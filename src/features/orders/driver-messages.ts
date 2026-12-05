import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderTransitionError,
} from '../../domain/orders/errors';
import type { OrderRefusal } from '../../domain/orders/guards';
import { describeOrderError } from './order-messages';

/** What the driver reads when accepting is refused: the office's messages talk of "esa persona". */
const ACCEPT_REFUSALS: Partial<Record<OrderRefusal, string>> = {
  driverBusy: 'Ya llevas un pedido. Termínalo para tomar otro.',
  driverNotOnShift: 'Tu jornada ya no está aprobada, así que no puedes tomar pedidos.',
  notEnoughStock: 'No te alcanzan los balones de tu carga para todo este pedido.',
  notATransition: 'Este pedido ya no está disponible. Actualizamos la lista.',
};

/** Message in Spanish for anything the driver's actions on an order can throw (PLAN 4.5). */
export function describeDriverOrderError(error: unknown): string {
  if (error instanceof OrderAlreadyTakenError) {
    return 'Otro repartidor tomó este pedido antes que tú. Actualizamos la lista.';
  }
  if (error instanceof OrderTransitionError && ACCEPT_REFUSALS[error.reason]) {
    return ACCEPT_REFUSALS[error.reason] ?? describeOrderError(error);
  }
  return describeOrderError(error);
}

/** Whether the list of pending orders is out of date after this error (read it again). */
export function isStalePendingError(error: unknown): boolean {
  return (
    error instanceof OrderAlreadyTakenError ||
    (error instanceof OrderTransitionError &&
      (error.reason === 'notATransition' || error.reason === 'notAllowed'))
  );
}

/** Whether the order in hand was changed by someone else (read it again, it may not be theirs). */
export function isStaleDeliveryError(error: unknown): boolean {
  return error instanceof OrderChangedError || isStalePendingError(error);
}
