import { MAX_ORDER_LINES, ORDER_NOTE_MAX_LENGTH } from '../../domain/orders/constants';
import type { CreationRefusal } from '../../domain/orders/creation';
import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderNotCreatedError,
  OrderNotRatedError,
  OrderRushError,
  OrderTransitionError,
  PricesChangedError,
} from '../../domain/orders/errors';
import type { OrderRefusal } from '../../domain/orders/guards';
import type { RatingRefusal } from '../../domain/orders/rating';
import type { CancelReason } from '../../domain/orders/reasons';
import { describeTenancyError } from '../tenancy/tenancy-messages';

/**
 * How each reason of a cancellation is called on screen (PLAN §11, 2026-10-16; the list is a
 * proposal to confirm with the user). "Sin balón vacío" comes from marketing §2.5.
 */
export const CANCEL_REASON_LABELS: Record<CancelReason, string> = {
  customerRequest: 'Lo pidió el cliente',
  noEmptyCylinder: 'Sin balón vacío',
  customerUnreachable: 'El cliente no contesta o no está',
  outOfStock: 'Sin stock',
  outOfCoverage: 'Fuera de zona',
  duplicate: 'Pedido repetido',
  other: 'Otro motivo',
};

const CREATION_MESSAGES: Record<CreationRefusal, string> = {
  notAllowed: 'Tu rol no permite registrar pedidos.',
  readOnly: 'La distribuidora está en solo lectura: no se pueden registrar pedidos.',
  notAcceptingOrders: 'Esta distribuidora no está recibiendo pedidos en este momento.',
  aliveOrderExists:
    'Ya tienes un pedido en curso con esta distribuidora. Espera a que llegue o cancélalo.',
  outOfCoverage: 'Esa dirección queda fuera de la zona de reparto de esta distribuidora.',
  empty: 'Agrega al menos un producto.',
  tooManyLines: `Un pedido admite hasta ${MAX_ORDER_LINES} productos distintos.`,
  duplicateLine: 'Ese producto ya está en el pedido: cambia su cantidad.',
  invalidQuantity: 'Indica cuántos balones, en números enteros.',
  invalidSaleMode: 'Elige si es recarga o balón completo.',
  unknownProduct: 'Uno de los productos ya no está en el catálogo. Vuelve a cargar la página.',
  productOff: 'Uno de los productos ya no está a la venta.',
  fullNotSold: 'Esta distribuidora no vende ese balón completo, solo la recarga.',
  tooManyCylinders: 'Superas el máximo de balones por pedido de esta distribuidora.',
};

const NOTE_RULE = `Escribe una nota de hasta ${ORDER_NOTE_MAX_LENGTH} caracteres, con letras o números.`;

const TRANSITION_MESSAGES: Record<OrderRefusal, string> = {
  readOnly: 'La distribuidora está en solo lectura: el pedido no puede cambiar.',
  notATransition: 'El pedido ya no está en un estado que permita ese cambio.',
  notAllowed: 'No puedes hacer ese cambio en este pedido.',
  noteRequired: `Cuenta por qué. ${NOTE_RULE}`,
  tooSoon: 'Espera unos segundos después de «Ya llegué» para marcar «Entregado».',
  overLoad: 'Ese pedido lleva más balones de los que quedan de la carga aprobada de la jornada.',
  driverRequired: 'Elige a quién se lo das.',
  sameDriver: 'El pedido ya lo tiene esa persona.',
  driverNotOnShift: 'Esa persona no tiene una jornada aprobada.',
  driverBusy: 'Esa persona ya lleva otro pedido.',
  notEnoughStock: 'Esa persona no lleva balones suficientes para todo el pedido.',
  reasonRequired: 'Elige el motivo de la cancelación.',
  customerReasonOnly: 'No puedes cancelar con ese motivo.',
  invalidNote: NOTE_RULE,
  paymentRequired: 'Registra cómo pagó el cliente.',
  amountMismatch: 'El cobro debe ser el total del pedido.',
  invalidCash:
    'Revisa con cuánto pagó: no puede ser menos que el total ni más de S/ 200 por encima.',
  // avisos-pedidos §9.2: the same line the payment panel shows when there is no number.
  noYapePlin: 'Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.',
};

const RATING_MESSAGES: Record<RatingRefusal, string> = {
  notAllowed: 'Solo quien hizo el pedido puede calificar la entrega.',
  notDelivered: 'Podrás calificar la entrega cuando recibas tu pedido.',
  noDriver: 'Este pedido no tiene repartidor que calificar.',
  alreadyRated: 'Ya calificaste esta entrega.',
  invalidRating: 'Elige de 1 a 5 estrellas.',
};

/** Message in Spanish for anything an order action can throw. */
export function describeOrderError(error: unknown): string {
  if (error instanceof OrderNotCreatedError) return CREATION_MESSAGES[error.reason];
  if (error instanceof OrderTransitionError) return TRANSITION_MESSAGES[error.reason];
  if (error instanceof OrderNotRatedError) return RATING_MESSAGES[error.reason];
  if (error instanceof OrderAlreadyTakenError) {
    return 'Alguien tomó este pedido antes. Vuelve a cargar la lista.';
  }
  if (error instanceof OrderChangedError) {
    return 'El pedido cambió mientras lo mirabas. Vuelve a cargarlo y revisa.';
  }
  if (error instanceof OrderRushError) {
    return 'Llegaron muchos pedidos en el mismo momento y este no se registró. Vuelve a intentarlo en unos segundos.';
  }
  if (error instanceof PricesChangedError) {
    return 'El total cambió: una oferta terminó o se agotó, o cambió un precio. Revisa el total nuevo antes de registrar.';
  }
  return describeTenancyError(error);
}
