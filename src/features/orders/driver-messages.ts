import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderTransitionError,
} from '../../domain/orders/errors';
import { MIN_SECONDS_BEFORE_DELIVERED } from '../../domain/orders/constants';
import type { OrderRefusal } from '../../domain/orders/guards';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeOrderError } from './order-messages';

/**
 * What the driver reads while "Entregado" still waits (avisos-pedidos §9.6): the minimum is the
 * platform's, never an accusation.
 */
export const DELIVERY_WAIT_NOTICE = `Espera un momento: la entrega se puede marcar ${MIN_SECONDS_BEFORE_DELIVERED} s después de llegar.`;

/** The line above "Entregado" while it waits (avisos-pedidos §9.6): why, then the countdown. */
export const DELIVERY_WAIT_REASON = 'Marca la entrega cuando el cliente ya tenga su balón.';

/** The countdown of that line, renewed every second. */
export const deliveryWaitCountdown = (seconds: number) => `Se activa en ${seconds} s.`;

/** "Entregado" itself while it waits: the seconds live inside the button. */
export const deliveryWaitLabel = (seconds: number) => `Entregado en ${seconds} s`;

/** Said once, politely, when the wait runs out: never every second. */
export const DELIVERY_OPEN_ANNOUNCEMENT = 'Ya puedes marcar la entrega';

/** What the driver reads when its action is refused: the office's messages talk of "esa persona". */
const DRIVER_REFUSALS: Partial<Record<OrderRefusal, string>> = {
  driverBusy: 'Ya llevas un pedido. Termínalo para tomar otro.',
  driverNotOnShift: 'Tu jornada ya no está aprobada, así que no puedes tomar pedidos.',
  notEnoughStock: 'No te alcanzan los balones de tu carga para todo este pedido.',
  notATransition: 'Este pedido ya no está disponible. Actualizamos la lista.',
  // Not about accepting: "Entregado" pressed before the wait the platform asks (PLAN 5.4).
  tooSoon: DELIVERY_WAIT_NOTICE,
};

/** Message in Spanish for anything the driver's actions on an order can throw (PLAN 4.5). */
export function describeDriverOrderError(error: unknown): string {
  if (error instanceof OrderAlreadyTakenError) {
    return 'Otro repartidor tomó este pedido antes que tú. Actualizamos la lista.';
  }
  if (error instanceof OrderTransitionError && DRIVER_REFUSALS[error.reason]) {
    return DRIVER_REFUSALS[error.reason] ?? describeOrderError(error);
  }
  return describeOrderError(error);
}

/**
 * Whether "Entregado" was refused for the 30 s wait (`tooSoon`): the screen then waits 30 s
 * again, counted from the refusal (field-tester, 2026-12-16: a phone whose clock runs ahead).
 */
export const isDeliveryWaitError = (error: unknown): boolean =>
  error instanceof OrderTransitionError && error.reason === 'tooSoon';

/**
 * Message for a failed "Entregado". A wait refusal after the screen already waited again is not
 * the wait: it says the generic refusal, so the driver is never sent round the wait forever.
 */
export function describeDeliveryError(error: unknown, hasWaitedAgain: boolean): string {
  if (hasWaitedAgain && isDeliveryWaitError(error)) {
    return describeOrderError(new PermissionDeniedError());
  }
  return describeDriverOrderError(error);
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
