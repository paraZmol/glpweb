import { EXPORT_INCLUDES_BLOCKS, EXPORT_LOG_NOTES_ONLY_ON_CANCEL } from './constants';

// The words the person reads inside the downloaded file (PLAN 10.2b-a): what it leaves out and
// where a list was cut. Spanish, like every text a person reads.

/** The lists of the file that may be cut at a cap. */
export type CappedSection = 'orders' | 'shifts' | 'shiftSettlements' | 'stockAdjustments';

/** Name of each list and its article: "las liquidaciones", "los pedidos". */
const SECTION_NAMES: Record<CappedSection, { name: string; article: 'los' | 'las' }> = {
  orders: { name: 'pedidos', article: 'los' },
  shifts: { name: 'jornadas', article: 'las' },
  shiftSettlements: { name: 'liquidaciones', article: 'las' },
  stockAdjustments: { name: 'ajustes de stock', article: 'los' },
};

/** A list reached its cap: it says how many it holds and which ones. */
export function truncationNotice(section: CappedSection, limit: number): string {
  const count = limit.toLocaleString('es-PE');
  const { name, article } = SECTION_NAMES[section];
  return `Tienes más de ${count} ${name}: este archivo trae solo ${article} ${count} más recientes.`;
}

const BLOCKS_NOTE = 'Los bloqueos que una distribuidora haya hecho a tu cuenta.';
const LOG_NOTES_NOTE =
  'Las notas de la bitácora de tus pedidos, salvo el motivo de una cancelación.';

/** What the app cannot read for the person, or leaves out on purpose. */
export const NOT_INCLUDED: readonly string[] = [
  ...(EXPORT_INCLUDES_BLOCKS ? [] : [BLOCKS_NOTE]),
  ...(EXPORT_LOG_NOTES_ONLY_ON_CANCEL ? [LOG_NOTES_NOTE] : []),
  'Las invitaciones enviadas a tu correo para unirte a una distribuidora.',
  'Las notas que escribiste en la bitácora de los pedidos como personal de una distribuidora.',
  'Las jornadas, liquidaciones y ajustes de stock de las distribuidoras donde ya no tienes ese rol.',
  'Las cifras de tus entregas en los resúmenes diarios de una distribuidora.',
  'Los pedidos por teléfono y las fichas de la libreta de clientes anotados con tu celular, que no están unidos a tu cuenta.',
  'Las calificaciones que recibieron tus entregas como repartidor.',
];

/** How to ask for what the file leaves out. */
export const FULL_COPY_NOTE =
  'Si quieres una copia que también incluya lo anterior, pídela como indica la Política de privacidad.';
