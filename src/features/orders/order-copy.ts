import type { LeftOutCause } from '../../domain/orders/promotion-pricer';
import type { CancelReason } from '../../domain/orders/reasons';
import type { OrderStatus } from '../../domain/orders/status';

// The words of the order screens that come from docs/legal/avisos-pedidos.md (§1, §2, §4, §5):
// they are used as written there. `[Distribuidora]` is the name of the distributor; the rest in
// brackets is data of the order.

export const SAFETY_NOTICE =
  'Si hueles a gas: no enciendas luces ni fuego, ventila, cierra la válvula y llama a los bomberos (116).';

export const REFILL_NOTICE =
  'Recarga: entregas un balón vacío por cada balón que recibes. Sin vacío, la entrega puede no completarse.';
export const FULL_NOTICE =
  'Balón completo: incluye el envase. No incluye regulador ni manguera, salvo que el nombre del producto lo diga.';
/** More offers apply than one order takes (MAX_PROMOTIONS_PER_ORDER, user 2026-12-13). */
export const promotionCapNotice = (max: number) =>
  `Cada pedido lleva como máximo ${max} ofertas distintas: se aplican las que más ahorran.`;
/** On the product whose offer the order leaves out, where the offer is read (2026-12-14, 12-15). */
export const offerLeftOutNotice = (cause: LeftOutCause, max: number, listPrice: string) =>
  cause === 'offerCap'
    ? `Esta oferta no entra: tu pedido ya tiene ${max} ofertas distintas. Pagas ${listPrice} cada uno.`
    : `Esta oferta no entra en tu pedido. Pagas ${listPrice} cada uno.`;
/** The same on its line of the summary. */
export const lineLeftOutNotice = (cause: LeftOutCause, max: number) =>
  cause === 'offerCap'
    ? `Sin oferta: el pedido ya tiene ${max} ofertas distintas.`
    : 'Sin oferta en esta línea.';
export const CANCEL_NOTICE = 'Puedes cancelar sin costo mientras no tengan repartidor.';
export const CONNECT_NOTICE =
  'Hornilla solo te conecta con la distribuidora: no cobra ni guarda tu dinero.';
export const DRIVER_DATA_NOTICE =
  'Su repartidor ve tus datos solo cuando el pedido pasa a ser suyo y deja de verlos al entregarlo. Antes solo ve los productos y una zona de unos 1 000 metros, no tu casa.';
export const ORDER_BUTTON = 'Hacer pedido';

/** What each way of buying is called on the screens; the full cylinder says it has its container. */
export const SALE_MODE_LABEL = {
  refill: 'Recarga',
  full: 'Balón completo (incluye envase)',
} as const;

export const soldBy = (name: string) =>
  `Vende y entrega ${name}. Hornilla solo te conecta con ella.`;
export const totalNotice = (total: string) =>
  `Total a pagar: ${total}. Precio final, con impuestos y reparto.`;
export const paymentNotice = (name: string) => `Pagas al recibir, directo a ${name}.`;
export const estimateNotice = (minutes: number) =>
  `Tiempo estimado: unos ${minutes} minutos (referencia, no garantía).`;
export const dataNotice = (name: string) =>
  `${name} y su repartidor verán tu nombre, celular y dirección para entregarte el pedido.`;
export const conditionsSummary = (hasFull: boolean) =>
  hasFull
    ? 'Condiciones del pedido: balón completo y tus datos'
    : 'Condiciones del pedido y tus datos';
export const limitReached = (max: number) => `Llegaste al máximo (${max} balones por pedido)`;
export const underButtonNotice = (name: string) =>
  `Al hacer el pedido pides a ${name} lo que ves aquí, a ese precio.`;
export const complaintsNotice = (name: string) =>
  `¿Algo no está bien con este pedido o su precio? Reclama a ${name}:`;
/** An order whose distributor is no longer listed (suspended, trial over): no phones to give. */
export const UNLISTED_NOTICE = 'Esta distribuidora no está atendiendo por Hornilla ahora.';
export const UNLISTED_COMPLAINTS = `${UNLISTED_NOTICE} No tenemos un contacto suyo para darte.`;
export const complaintsFallback = (phone: string) =>
  `Pídele su Libro de Reclamaciones por su teléfono: ${phone}`;

/** Why the form cannot send the order, in the words of §1 ("Si el pedido no se puede hacer"). */
export const REFUSALS = {
  aliveOrder: (name: string) =>
    `Ya tienes un pedido en curso con ${name}. Podrás hacer otro cuando se entregue o se cancele.`,
  outOfCoverage: (name: string) => `${name} no llega hasta esta dirección.`,
  tooManyCylinders: (name: string, max: number) =>
    `${name} atiende hasta ${max} balones por pedido.`,
  notAccepting: (name: string) => `${name} no está recibiendo pedidos ahora.`,
  /**
   * The rules refused it for a reason the form cannot know: a product that left the sale
   * meanwhile, orders closed for launch, or an account the distributor blocked (PLAN 4.4). The
   * account is not told which: the same words for all of them.
   */
  notSent: (name: string) =>
    `No pudimos enviar tu pedido a ${name}. Si vuelve a pasar, pídelo por teléfono a la distribuidora.`,
};

export const CANCEL_QUESTION = '¿Cancelar este pedido? No tiene costo.';
export const CANCELLED_BY_CUSTOMER = 'Cancelaste tu pedido.';
export const ASSIGNED_CANCEL_NO_PHONE =
  'Tu pedido ya tiene repartidor, así que ya no se puede cancelar desde aquí.';
export const assignedCancelNotice = (name: string, phone: string) =>
  `Tu pedido ya tiene repartidor. Para cancelarlo, llama a ${name}: ${phone}.`;

/** What a customer reads when the distributor cancelled (§4, "Cliente"). */
export const CUSTOMER_REASON_LABELS: Record<CancelReason, string> = {
  customerRequest: 'Lo pediste tú',
  noEmptyCylinder: 'No tenías un balón vacío para entregar',
  customerUnreachable: 'No pudimos comunicarnos contigo',
  outOfStock: 'No tenía el producto disponible',
  outOfCoverage: 'Tu dirección queda fuera de su zona',
  duplicate: 'Estaba repetido',
  other: 'Otro motivo',
};

/** The line shown for a cancelled order; `note` comes from the log, never from the order. */
export function cancellationNotice(reason: CancelReason, name: string, note: string | null) {
  if (reason === 'customerRequest') return CANCELLED_BY_CUSTOMER;
  const motive =
    reason === 'other' && note ? `Otro motivo: ${note}` : CUSTOMER_REASON_LABELS[reason];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} canceló tu pedido. Motivo: ${motive}`;
}

// The rating is of the person who delivered, not of the distributor (user, 2026-12-13): the
// copy says whom it is about and that this person never sees it nor who gave it.
export const RATE_QUESTION = '¿Cómo te trató la persona que te llevó el gas?';
export const RATE_HINT =
  'Califica la entrega de 1 a 5 (opcional): si fue amable y respetuosa contigo, o si te incomodó o te faltó el respeto.';
export const RATING_NOTICE = (name: string) =>
  `La ven solo ${name}: su titular y su central de pedidos. Quien te entregó el pedido no la ve ni sabe quién la puso. No se publica en Hornilla. Se da una sola vez y no se cambia.`;
export const RATED_THANKS = 'Gracias por calificar.';
export const RATED_PRIVATE = 'Calificaste la entrega. Quien te la entregó no ve tu calificación.';
export const RATING_UNKNOWN =
  'No pudimos ver si ya calificaste la entrega. Vuelve a intentar en un momento.';

/** Where each status stands for the person waiting: the headline and the step of the line. */
export const STATUS_COPY: Record<OrderStatus, { headline: string; step: string }> = {
  pending: { headline: 'Esperando repartidor', step: 'Pedido recibido' },
  assigned: { headline: 'Un repartidor tiene tu pedido', step: 'Con repartidor' },
  onTheWay: { headline: 'Tu pedido va en camino', step: 'En camino' },
  arrived: { headline: 'Tu repartidor llegó', step: 'Llegó' },
  delivered: { headline: 'Entregado', step: 'Entregado' },
  cancelled: { headline: 'Pedido cancelado', step: 'Cancelado' },
};
