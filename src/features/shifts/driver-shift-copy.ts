// What the driver reads about its shift in phase 5 (PLAN 5.3, 5.5): the exact texts of
// docs/legal/avisos-pedidos.md §9.5, §9.6 and §9.8. Change them there first.
import type { ShiftStatus } from '../../domain/shifts/status';

/** §9.5: the driver, paused. */
export const PAUSED_NOTICE = 'Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.';

/**
 * §9.6: above the form that ends the shift, word for word, in its two sentences: the screen shows
 * the first and keeps the second behind "Ver más".
 */
export function endShiftNotice(distributorName: string): { first: string; more: string } {
  return {
    first: `Al terminar tu jornada se anota el kilometraje de llegada y ${distributorName} cuenta contigo lo que devolviste.`,
    more: 'Verás tu cuadre: lo que saliste, lo que entregaste, lo que te queda y lo que cobraste.',
  };
}

/** §9.6: with an order still in hand. */
export const CARRYING_NOTICE = 'Termina o devuelve tu pedido antes de cerrar la jornada.';

/** §9.8: above the driver's view of its settlement. */
export function settlementHeading(dateText: string, distributorName: string): string {
  return `Así quedó la liquidación de tu jornada del ${dateText}. La ven solo ${distributorName} (su titular) y tú.`;
}

/** §9.8: below it; the contact of Hornilla is linked after this sentence. */
export function settlementFooter(distributorName: string): string {
  return `Si no estás de acuerdo con una diferencia o con su nota, habla con ${distributorName}. Puedes pedir una copia y anotar tu desacuerdo escribiendo a Hornilla`;
}

/**
 * The lead of `/reparto/jornada`, true for where the shift stands (not a notice of
 * avisos-pedidos): asking for the exit only while there is none to run. While the shift is
 * still unknown (undefined) the line keeps its room, so the page does not jump.
 */
export function shiftPageLead(
  shift: { status: ShiftStatus } | null | undefined,
  distributorName: string,
): string {
  if (shift === undefined) return '\u00a0';
  const asking = `Pides la salida a ${distributorName}; la central cuenta tu carga y la aprueba.`;
  switch (shift?.status) {
    case 'approved':
      return 'Estás en reparto: desde aquí pausas o terminas tu jornada.';
    case 'paused':
      return 'Desde aquí reanudas o terminas tu jornada.';
    case 'closing':
      return `${distributorName} revisa tu cuadre y liquida tu jornada.`;
    case 'closed':
      return `Tu última jornada ya está liquidada. Para salir otra vez, pides la salida a ${distributorName}.`;
    default:
      return asking;
  }
}
