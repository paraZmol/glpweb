import {
  MAX_EMPTIES_RECEIVED,
  MAX_LOAD_PRODUCTS,
  MAX_LOAD_UNITS,
  MAX_ODOMETER_KM,
  MAX_SHIFT_KM,
  REJECTION_NOTE_MAX_LENGTH,
  SETTLEMENT_NOTE_MAX_LENGTH,
} from '../../domain/shifts/constants';
import type { ApprovalRefusal } from '../../domain/shifts/decision';
import {
  ShiftChangeError,
  ShiftDecisionError,
  ShiftNotFoundError,
  ShiftNotOpenedError,
  ShiftSettlementError,
} from '../../domain/shifts/errors';
import type { ClosingRefusal, PauseRefusal } from '../../domain/shifts/lifecycle';
import type { OpeningRefusal } from '../../domain/shifts/opening';
import type { SettlementRefusal } from '../../domain/shifts/settlement';
import type { ShiftStatus } from '../../domain/shifts/status';
import { InvalidInputError } from '../../domain/tenancy/errors';
import type { FieldIssue } from '../../domain/tenancy/field-checks';
import { describeFieldIssue, describeTenancyError } from '../tenancy/tenancy-messages';

/** How each status of a shift is called on screen. */
export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  requested: 'Espera aprobación',
  approved: 'En reparto',
  paused: 'En pausa',
  closing: 'Por liquidar',
  rejected: 'No aprobada',
  closed: 'Liquidada',
};

/** Kilometres as said on screen: `1,227 km`. */
export const formatKm = (km: number) => `${km.toLocaleString('es-PE')} km`;

const BELOW_LAST =
  'El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo';

/** avisos-pedidos §9.6, with the vehicle's last settled arrival when it is known. */
export function startBelowLastMessage(lastKm: number | null): string {
  return lastKm === null ? `${BELOW_LAST}.` : `${BELOW_LAST} (${formatKm(lastKm)}).`;
}

/** The wait between two changes of a shift (`PAUSE_TOGGLE_MIN_SECONDS`), said, not refused. */
export function pauseWaitNotice(isPaused: boolean, seconds: number): string {
  return `La jornada acaba de cambiar: podrás ${isPaused ? 'reanudarla' : 'pausarla'} en ${seconds} s.`;
}

/** The same wait, said discreetly under the driver's own button, which stays in place. */
export function driverPauseWaitNotice(isPaused: boolean, seconds: number): string {
  return `Podrás ${isPaused ? 'reanudar' : 'pausar'} en ${seconds} s.`;
}

const LOAD_RULE = `Indica cuántos balones llenos llevas de cada producto, de 1 a ${MAX_LOAD_UNITS}, hasta ${MAX_LOAD_PRODUCTS} productos.`;

const SHIFT_FIELD_MESSAGES: Record<string, string> = {
  'vehicleId:required': 'Elige el vehículo con el que sales.',
  'vehicleId:unavailable': 'Ese vehículo no está en uso. Elige otro.',
  'helperId:invalid': 'El ayudante solo va con un camión o camioneta de la lista.',
  'helperId:unavailable': 'Esa persona ya no figura como ayudante activo.',
  'load:required': 'Indica al menos un balón lleno.',
  'load:tooLong': LOAD_RULE,
  'load:invalid': LOAD_RULE,
  'load:outOfRange': 'Llevas más balones de los que caben en el vehículo.',
  'startOdometerKm:invalid': 'Escribe el kilometraje en números enteros.',
  'startOdometerKm:outOfRange': `Escribe un kilometraje de 0 a ${MAX_ODOMETER_KM}.`,
  // avisos-pedidos §9.6; with the km, see `describeOdometerIssue`.
  'startOdometerKm:notAbove': startBelowLastMessage(null),
  'startOdometerKm:required': 'Escribe el kilometraje de salida.',
  'endOdometerKm:invalid': 'Escribe el kilometraje de llegada en números enteros.',
  // Typed as digits it is never negative: out of range means a trip over the cap.
  'endOdometerKm:outOfRange': `Una jornada no puede sumar más de ${formatKm(MAX_SHIFT_KM)}: revisa el kilometraje de llegada.`,
  'endOdometerKm:required': 'Escribe el kilometraje de llegada.',
  'endOdometerKm:notAbove': 'El kilometraje de llegada no puede ser menor que el de salida.',
  'returnedFull:unavailable': 'Solo cuentan los productos con los que salió la jornada.',
  'emptiesReceived:unavailable': 'Solo cuentan los productos con los que salió la jornada.',
  'returnedFull:invalid': 'Escribe los balones llenos devueltos en números enteros.',
  'returnedFull:outOfRange': 'No pueden volver más balones llenos de los que salieron.',
  'emptiesReceived:invalid': 'Escribe los balones vacíos en números enteros.',
  'emptiesReceived:outOfRange': `Escribe de 0 a ${MAX_EMPTIES_RECEIVED} balones vacíos.`,
  'cashReceivedCents:invalid': 'Escribe el efectivo recibido con céntimos exactos.',
  'cashReceivedCents:outOfRange': 'Revisa el efectivo recibido.',
  'note:required': 'Cuenta por qué no sale la jornada.',
  'settlementNote:required': 'Hay una diferencia: cuenta por qué.',
  'settlementNote:tooLong': `La nota admite hasta ${SETTLEMENT_NOTE_MAX_LENGTH} caracteres.`,
  'settlementNote:invalid': 'Escribe la nota con letras o números, sin caracteres invisibles.',
  'note:tooLong': `El motivo admite hasta ${REJECTION_NOTE_MAX_LENGTH} caracteres.`,
  'note:invalid': 'Escribe el motivo con letras o números, sin caracteres invisibles.',
};

/** Message in Spanish for one rejected field of the shift forms. */
export function describeShiftIssue(issue: FieldIssue): string {
  return (
    SHIFT_FIELD_MESSAGES[`${issue.field}:${issue.code}`] ??
    // `returnedFull.p00` and the like: one message per kind of count.
    SHIFT_FIELD_MESSAGES[`${issue.field.split('.')[0]}:${issue.code}`] ??
    describeFieldIssue(issue)
  );
}

/**
 * Message in Spanish for a rejected odometer, naming the vehicle's last settled arrival when the
 * departure falls below it and that km is known (avisos-pedidos §9.6).
 */
export function describeOdometerIssue(
  issue: { field: 'startOdometerKm' | 'endOdometerKm'; code: FieldIssue['code'] },
  lastKm: number | null = null,
): string {
  if (issue.field === 'startOdometerKm' && issue.code === 'notAbove') {
    return startBelowLastMessage(lastKm);
  }
  return describeShiftIssue(issue);
}

/**
 * Message in Spanish for one rejected field of the settlement form: its note is not the
 * rejection's, and a corrected departure below the vehicle's last arrival names that km.
 */
export function describeSettlementIssue(issue: FieldIssue, vehicleLastKm: number | null = null) {
  const { field, code } = issue;
  if (field === 'startOdometerKm' || field === 'endOdometerKm') {
    return describeOdometerIssue({ field, code }, vehicleLastKm);
  }
  if (field !== 'note') return describeShiftIssue(issue);
  return SHIFT_FIELD_MESSAGES[`settlementNote:${code}`] ?? describeFieldIssue(issue);
}

/** Field name → message, to paint a shift form after an `InvalidInputError`. */
export function shiftFieldMessagesOf(error: unknown): Record<string, string> {
  if (!(error instanceof InvalidInputError)) return {};
  return Object.fromEntries(error.issues.map((issue) => [issue.field, describeShiftIssue(issue)]));
}

const OPENING_MESSAGES: Record<OpeningRefusal, string> = {
  notDriver: 'Solo el reparto abre jornadas.',
  readOnly: 'La distribuidora está en solo lectura: no se pueden abrir jornadas.',
  shiftOpen: 'Ya tienes una jornada abierta: no puedes abrir otra hasta que termine o la rechacen.',
  helperBusy:
    'Esa persona ya va como ayudante en otra jornada abierta. Elige a otra o sal sin ayudante.',
};

const CHANGE_MESSAGES: Record<PauseRefusal | ClosingRefusal, string> = {
  notAllowed: 'Solo quien reparte en esta jornada, la central o el titular pueden cambiarla.',
  readOnly: 'La distribuidora está en solo lectura: la jornada no puede cambiar.',
  notApproved: 'Solo se pausa una jornada en reparto.',
  notPaused: 'Esta jornada no está en pausa.',
  tooSoon: 'La jornada acaba de cambiar. Espera unos segundos y vuelve a intentarlo.',
  notOut: 'Esta jornada no está en reparto. Actualizamos la jornada.',
  carryingOrder:
    'Todavía lleva un pedido: entrégalo o pide a la central que lo quite antes de terminar.',
};

const SETTLEMENT_MESSAGES: Record<SettlementRefusal | 'ordersChanged', string> = {
  notOwner: 'Solo el titular liquida las jornadas.',
  ownShift: 'Nadie liquida su propia jornada.',
  readOnly: 'La distribuidora está en solo lectura: no se puede liquidar.',
  notClosing: 'Esta jornada no está por liquidar. Actualizamos la lista.',
  ordersChanged: 'Los pedidos de la jornada cambiaron mientras liquidabas. Vuelve a intentarlo.',
};

const DECISION_MESSAGES: Record<ApprovalRefusal, string> = {
  notAllowed: 'Solo la central o el titular aprueban la salida.',
  ownShift: 'Nadie aprueba ni rechaza su propia jornada: pídeselo a otra persona de la central.',
  readOnly: 'La distribuidora está en solo lectura: la jornada no puede cambiar.',
  notRequested: 'Esta jornada ya la resolvió otra persona. Actualizamos la lista.',
  empty: 'Indica al menos un balón lleno.',
  tooManyProducts: LOAD_RULE,
  invalidLine: LOAD_RULE,
  overCapacity: 'Son más balones de los que caben en su vehículo.',
  notEnoughPlantStock: 'En planta no hay balones llenos suficientes para esa carga.',
};

/** Message in Spanish for anything a shift action can throw. */
export function describeShiftError(error: unknown): string {
  if (error instanceof ShiftNotOpenedError) return OPENING_MESSAGES[error.reason];
  if (error instanceof ShiftDecisionError) return DECISION_MESSAGES[error.reason];
  if (error instanceof ShiftChangeError) return CHANGE_MESSAGES[error.reason];
  if (error instanceof ShiftSettlementError) return SETTLEMENT_MESSAGES[error.reason];
  if (error instanceof ShiftNotFoundError) {
    return 'Esa jornada ya no está en la lista. Vuelve a cargarla.';
  }
  if (error instanceof InvalidInputError) {
    return error.issues[0] ? describeShiftIssue(error.issues[0]) : 'Revisa los datos.';
  }
  return describeTenancyError(error);
}
