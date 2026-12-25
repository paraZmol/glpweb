import { type DoorPointRefusal, DoorPointError } from '../../domain/customers/door-point';
import { OfflineError } from '../../domain/tenancy/errors';
import { GeolocationFailure, type GeolocationFailureReason } from '../../lib/geolocation';
import { describeTenancyError } from '../tenancy/tenancy-messages';

// Texts of the book of customers (PLAN 4.9): the office's screen, the phone order and the
// driver's door. They must match docs/legal/avisos-pedidos.md §3b word for word: change them
// there first.

export const BOOK_COPY = {
  tab: 'Libreta',
  // The header of docs/legal §3b, split into its first sentence (the title) and the rest.
  heading: (distributor: string) => `Libreta de clientes de ${distributor}.`,
  lead: 'Solo para quien aceptó que lo guardes. La ven el titular y la central; el repartidor ve solo la ficha del pedido que lleva. Si alguien te pide corregir o borrar sus datos, hazlo ese mismo día.',
  fieldsNotice:
    'Anota solo lo necesario para entregar. No escribas DNI, correo, deudas ni opiniones sobre la persona.',
  searchLabel: 'Buscar por celular',
  searchHint: 'Con los nueve dígitos se busca en toda la libreta.',
  searching: 'Buscando…',
  filterAll: 'Todas',
  filterExpired: (count: number) => `Vencidas (${count})`,
  empty: 'La libreta está vacía.',
  emptyHint:
    'Se llena desde el pedido por teléfono, cuando la persona acepta y marcas «Guardar en la libreta de clientes».',
  noMatchTitle: 'Ninguna ficha con esos dígitos.',
  noMatch:
    'Ninguna ficha de esta lista tiene esos dígitos. Escribe el celular completo para buscar en toda la libreta.',
  pageCap: (count: number) =>
    `Se muestran las ${count} fichas guardadas más recientemente. Para encontrar otra, escribe su celular completo.`,
  noCard: (phone: string) => `No hay ficha para ${phone}.`,
  create: 'Crear ficha',
  edit: 'Editar',
  view: 'Ver',
  remove: 'Borrar',
  removeQuestion: (who: string) => `¿Borrar a ${who} de la libreta?`,
  removeEffect:
    'Se borran su nombre, su dirección, su referencia y el punto de su puerta. Sus pedidos no cambian.',
  removeConfirm: 'Borrar de la libreta',
  removed: 'Ficha borrada.',
  saved: 'Ficha guardada.',
  gone: 'Esta ficha ya no está en la libreta: alguien la borró. No se guardó nada.',
  noName: 'Sin nombre',
  expired: (date: string) => `Sin pedidos desde ${date}. Si ya no te pide, bórrala.`,
  expiredTag: 'Vencida',
  withPoint: 'Con punto',
  withoutPoint: 'Sin punto',
  readOnly:
    'Tu distribuidora está en solo lectura: puedes ver la libreta, pero no crear, editar ni borrar fichas.',
  pickHint: 'Elige una ficha para editarla, o busca un celular para crear una.',
  back: 'Volver a la libreta',
} as const;

/** The phone order: the card of the number typed, and the box that keeps the caller. */
export const PHONE_BOOK_COPY = {
  found:
    'Este número está en la libreta. Pídele su nombre y su dirección y compáralos; no se los leas tú.',
  forgetWhen: 'Si pide que la borren:',
  forget: 'Bórrala desde la libreta al terminar la llamada.',
  use: (who: string) => `Usar los datos de ${who}`,
  strip: (who: string) => `En la libreta: ${who}`,
  applyShort: 'Usar los datos',
  replaceQuestion: '¿Reemplazar lo que ya escribiste?',
  replaceEffect:
    'Se cambian el nombre, la dirección, la referencia y el punto por los de la libreta. El carrito no cambia.',
  replaceConfirm: 'Reemplazar',
  keep: 'Mantener lo escrito',
  applied: 'Datos de la libreta: compáralos con lo que diga la persona.',
  failed: 'No pudimos revisar la libreta. Puedes seguir anotando.',
  retry: 'Buscar otra vez',
  cleared: 'Quitamos los datos de la ficha anterior.',
  script: (distributor: string) =>
    `¿Quieres que ${distributor} guarde tu nombre, tu dirección y el punto de tu puerta para tus próximos pedidos? Así no tienes que dictarlos otra vez. Los ven solo ${distributor} y el repartidor que te lleve el gas, y los borramos si pasa un año sin que nos pidas o cuando tú nos digas. Es opcional: si no quieres, igual te llevamos el pedido.`,
  scriptTitle: 'Leer a la persona antes de marcar',
  scriptAfter: 'Si no acepta, el pedido se registra igual y sus datos no quedan en la libreta.',
  saveLabel: 'Guardar en la libreta de clientes',
  saveHint: 'Márcala solo si la persona dijo que sí después de oír el texto.',
  cardGone: (order: string) =>
    `Registraste el pedido ${order}. La ficha de este número se borró mientras anotabas: no se guardó. Si la persona quiere estar en la libreta, pregúntale otra vez y créala en «Libreta».`,
} as const;

/** The driver at the door: one tap, one GPS reading, said under the button before the browser asks. */
export const DOOR_COPY = {
  button: 'Estoy en la puerta: guardar este punto',
  under:
    'Úsalo solo frente a la puerta de este cliente. Hornilla toma una sola vez la ubicación de tu celular para guardarla; no se guarda tu recorrido. Si no la das, la entrega sigue igual.',
  locating: 'Buscando tu ubicación…',
  offline: 'Sin conexión: no se puede guardar ahora.',
  waiting: (seconds: number) => `Disponible en ${seconds} s`,
  imprecise: (meters: number) =>
    `La señal es imprecisa (±${meters} m): el punto podría quedar lejos de la puerta. ¿Guardar igual?`,
  saveAnyway: 'Guardar igual',
  retry: 'Volver a intentar',
  tooWide: (meters: number) =>
    `La señal del GPS es muy imprecisa (±${meters} m): el punto no se guardó. Espera un momento o sal a la calle y vuelve a intentar.`,
  unknown: 'No sabemos si se guardó: revisa tu conexión.',
  leftWhileLocating: 'El punto de la puerta no se guardó: la ubicación llegó tarde.',
  saved: (distributor: string) =>
    `Punto guardado. ${distributor} lo usará para sus próximas entregas.`,
  savedLink: 'Cómo llegar al punto guardado',
} as const;

const GPS_MESSAGES: Record<GeolocationFailureReason, string> = {
  denied:
    'Tu celular no dejó usar la ubicación. Permite la ubicación para Hornilla en los ajustes del navegador y vuelve a intentar.',
  unavailable: 'No hay señal de GPS aquí. Acércate a la calle o a una ventana y vuelve a intentar.',
  timeout: 'La ubicación tardó demasiado en llegar. Vuelve a intentar.',
  unsupported: 'Este navegador no puede dar la ubicación. El punto no se guardó.',
};

// Partial on purpose: a new refusal of the domain falls back to the general text below.
const DOOR_REFUSALS: Partial<Record<DoorPointRefusal, string>> = {
  readOnly: 'La distribuidora está en solo lectura: por ahora no se guardan puntos.',
  notYourOrder: 'Este pedido ya no es tuyo: el punto no se guardó.',
  noCard: 'Esta persona ya no está en la libreta: el punto no se guardó.',
  notArrived: 'Primero marca «Llegué»: el punto se guarda en la puerta.',
  otherPhone: 'El punto solo se guarda para el celular de este pedido.',
  tooSoon: 'Este punto se guardó hace unos segundos. Espera un momento y vuelve a intentar.',
  invalidPoint: 'La ubicación que dio tu celular no es válida. Vuelve a intentar.',
};

const DOOR_REFUSED = 'En este pedido no se puede guardar el punto.';

/**
 * Message in Spanish for anything "Estoy en la puerta" can throw. `readyAt`: the time (already
 * formatted) from which the point can be saved again, said when it was too soon.
 */
export function describeDoorPointError(error: unknown, readyAt?: string): string {
  if (error instanceof GeolocationFailure) return GPS_MESSAGES[error.reason];
  if (error instanceof DoorPointError && error.reason === 'tooSoon' && readyAt) {
    // "10:15 a. m." already ends in a period: never "a. m..".
    const end = readyAt.endsWith('.') ? '' : '.';
    return `Este punto se guardó hace unos segundos. Podrás guardarlo otra vez desde las ${readyAt}${end}`;
  }
  if (error instanceof DoorPointError) return DOOR_REFUSALS[error.reason] ?? DOOR_REFUSED;
  if (error instanceof OfflineError) {
    return 'Sin conexión: el punto no se guardó. Vuelve a intentar cuando regrese la señal.';
  }
  return describeTenancyError(error);
}
