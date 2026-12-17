import { formatMoney } from '../../domain/money/format';
import type { DraftReading } from './settlement-draft';

// The words of the office's pause and of the owner's settlement, as docs/legal/avisos-pedidos.md
// §9.5 and §9.7 write them. `[Nombre]` is the name of the driver.

/** §9.5: what pausing a driver costs, said before it is done. */
export const pauseCost = (driverName: string) =>
  `${driverName} dejará de recibir pedidos nuevos hasta que se reanude. Termina el pedido que lleva.`;

/** §9.7: above the settlement form. */
export const settlementReaders = (driverName: string) =>
  `Esta liquidación la ven solo tú y ${driverName}. Queda registrada con la fecha y no se cambia desde Hornilla.`;

/** §9.7: the field any difference requires (it only shows then), and its help. */
export const SETTLEMENT_NOTE_LABEL = 'Nota de la diferencia (obligatoria)';
export const SETTLEMENT_NOTE_HINT =
  'Cuenta qué pasó con los balones o el efectivo. Escribe solo hechos: sin acusaciones, sin datos de otras personas ni de salud.';

/** §9.7: under the button. */
export const SETTLE_BUTTON = 'Liquidar jornada';
export const SETTLEMENT_RESPONSIBILITY =
  'Lo que decidas hacer con una diferencia lo decides y respondes tú, como empleador o contratante: Hornilla no descuenta nada ni revisa si la diferencia es justa.';

/** The one question before settling: what cannot be changed afterwards. */
export const SETTLE_QUESTION = '¿Liquidar la jornada?';
export const SETTLE_COST = 'Quedará registrada con fecha y no se podrá cambiar.';

/** The odometers stay folded: they are corrected only when the driver's are wrong. */
export const KM_TOGGLE = 'Corregir kilometraje (solo si está mal)';

/** §9.7: the dispatcher sees the shift waits, never the money nor the button. */
export const CLOSING_FOR_DISPATCHER =
  'Esta jornada está por liquidar. La liquida el titular de la distribuidora: aquí no se muestran el efectivo ni la liquidación.';
export const CLOSED_FOR_DISPATCHER =
  'Esta jornada está liquidada. Su liquidación la ven solo el titular y quien repartió.';
export const SETTLED_BY_OWNER = 'La liquida el titular.';

/** Units counted against units expected, in words: never colour alone. */
export function unitsMismatchLabel(mismatch: number): string {
  if (mismatch === 0) return 'Cuadra';
  const units = Math.abs(mismatch);
  if (mismatch < 0) return units === 1 ? 'Falta 1' : `Faltan ${units}`;
  return units === 1 ? 'Sobra 1' : `Sobran ${units}`;
}

/** Cash received against cash expected, in words. */
export function cashMismatchLabel(mismatchCents: number, currency: string): string {
  if (mismatchCents === 0) return 'Cuadra';
  const amount = formatMoney(Math.abs(mismatchCents), currency);
  return mismatchCents < 0 ? `Faltan ${amount}` : `Sobran ${amount}`;
}

/** "falta 1 vacío", "sobran 2 llenos": one kind of cylinder, in words. */
function unitsWords(units: number, singular: string, plural: string): string {
  const count = Math.abs(units);
  const verb = units < 0 ? (count === 1 ? 'falta' : 'faltan') : count === 1 ? 'sobra' : 'sobran';
  return `${verb} ${count} ${count === 1 ? singular : plural}`;
}

/**
 * Every difference of the count, for the question before settling ("Faltan S/ 4.00 en efectivo ·
 * falta 1 vacío"); null when everything squares. Shortfalls and surpluses of different products
 * are said apart, never netted out.
 */
export function differencesSummary(reading: DraftReading, currency: string): string | null {
  const sum = (pick: (mismatch: number) => boolean, kind: 'fullMismatch' | 'emptiesMismatch') =>
    reading.lines.reduce((total, line) => {
      const mismatch = line[kind] ?? 0;
      return pick(mismatch) ? total + mismatch : total;
    }, 0);
  const parts: string[] = [];
  const cash = reading.cashMismatchCents ?? 0;
  if (cash !== 0) parts.push(`${cashMismatchLabel(cash, currency)} en efectivo`);
  for (const [kind, singular, plural] of [
    ['fullMismatch', 'lleno', 'llenos'],
    ['emptiesMismatch', 'vacío', 'vacíos'],
  ] as const) {
    for (const units of [sum((m) => m < 0, kind), sum((m) => m > 0, kind)]) {
      if (units !== 0) parts.push(unitsWords(units, singular, plural));
    }
  }
  if (parts.length === 0) return null;
  const text = parts.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
