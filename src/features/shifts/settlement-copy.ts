import { formatMoney } from '../../domain/money/format';

// The words of the office's pause and of the owner's settlement, as docs/legal/avisos-pedidos.md
// §9.5 and §9.7 write them. `[Nombre]` is the name of the driver.

/** §9.5: what pausing a driver costs, said before it is done. */
export const pauseCost = (driverName: string) =>
  `${driverName} dejará de recibir pedidos nuevos hasta que se reanude. Termina el pedido que lleva.`;

/** §9.7: above the settlement form. */
export const settlementReaders = (driverName: string) =>
  `Esta liquidación la ven solo tú y ${driverName}. Queda registrada con la fecha y no se cambia desde Hornilla.`;

/** §9.7: the field any difference requires, and its help. */
export const SETTLEMENT_NOTE_LABEL = 'Nota de la diferencia';
export const SETTLEMENT_NOTE_HINT =
  'Cuenta qué pasó con los balones o el efectivo. Escribe solo hechos: sin acusaciones, sin datos de otras personas ni de salud.';

/** §9.7: under the button. */
export const SETTLE_BUTTON = 'Liquidar jornada';
export const SETTLEMENT_RESPONSIBILITY =
  'Lo que decidas hacer con una diferencia lo decides y respondes tú, como empleador o contratante: Hornilla no descuenta nada ni revisa si la diferencia es justa.';

/** §9.7: the dispatcher sees the shift waits, never the money nor the button. */
export const CLOSING_FOR_DISPATCHER =
  'Esta jornada está por liquidar. La liquida el titular de la distribuidora: aquí no se muestran el efectivo ni la liquidación.';
export const CLOSED_FOR_DISPATCHER =
  'Esta jornada está cerrada. Su liquidación la ven solo el titular y quien repartió.';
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
