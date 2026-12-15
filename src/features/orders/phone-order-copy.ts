// The notices of the phone-order form. They must match docs/legal/avisos-pedidos.md §3 and the
// privacy policy §2: change them there first.

export const PHONE_INFORMED_LABEL = 'Ya le avisé a la persona que sus datos se anotan.';
export const PHONE_INFORMED_ERROR = 'Marca que ya le avisaste a la persona antes de registrar.';
export const PHONE_FIELDS_NOTICE =
  'Anota solo lo necesario para entregar. No escribas DNI, correo ni datos de otras personas.';
export const PHONE_OUTSIDE_NOTICE =
  'Esta dirección queda fuera de tu zona de reparto. Confirma con la persona el precio y el tiempo antes de guardar. El pedido solo guarda el total de los productos: no cobres nada aparte que no se haya dicho.';
export const PHONE_SCRIPT_TITLE = 'Guion para la llamada';
/** The promotions did not load (user 2026-12-13): the call is still taken, at list price. */
export const PHONE_NO_PROMOTIONS_NOTICE =
  'No se pudieron cargar las promociones. Puedes registrar el pedido a precio de lista: el total que ves es el que se guarda. Si la persona pregunta por una oferta, vuelve a intentar antes de registrar.';
export const PHONE_NO_PROMOTIONS_RETRY = 'Volver a cargar las promociones';

export const phoneNotice = (distributor: string): string =>
  `Antes de anotar, avisa a quien llama: «Voy a anotar tu nombre, tu celular y tu dirección para entregarte el pedido. Los ven ${distributor} y el repartidor. Si quieres corregirlos o que los borremos, pídelo a ${distributor}.»`;

export const phoneTotalNotice = (total: string, minutes: number, distributor: string): string =>
  `Dile a quien llama el total (${total}) y que los ${minutes} minutos son un estimado. Paga al recibir, a ${distributor}.`;

/** The four lines the central can read as they are (docs/legal/avisos-pedidos.md §3). */
export const phoneScript = (distributor: string, phone: string): readonly string[] => [
  'Para entregarte el pedido voy a anotar tu nombre, tu celular y tu dirección.',
  `Los verá ${distributor} y el repartidor que te lo lleve, solo para esta entrega.`,
  `Si quieres corregirlos o que los borremos, se lo pides a ${distributor}: ${phone}.`,
  '¿Estás de acuerdo?',
];
