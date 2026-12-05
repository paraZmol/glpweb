import {
  MAX_LOAD_PRODUCTS,
  MAX_LOAD_UNITS,
  MAX_ODOMETER_KM,
  REJECTION_NOTE_MAX_LENGTH,
} from '../../domain/shifts/constants';
import type { ApprovalRefusal } from '../../domain/shifts/decision';
import {
  ShiftDecisionError,
  ShiftNotFoundError,
  ShiftNotOpenedError,
} from '../../domain/shifts/errors';
import type { OpeningRefusal } from '../../domain/shifts/opening';
import type { ShiftStatus } from '../../domain/shifts/status';
import { InvalidInputError } from '../../domain/tenancy/errors';
import type { FieldIssue } from '../../domain/tenancy/field-checks';
import { describeFieldIssue, describeTenancyError } from '../tenancy/tenancy-messages';

/** How each status of a shift is called on screen. */
export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  requested: 'Espera aprobación',
  approved: 'En reparto',
  paused: 'En pausa',
  rejected: 'No aprobada',
  closed: 'Cerrada',
};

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
  'note:required': 'Cuenta por qué no sale la jornada.',
  'note:tooLong': `El motivo admite hasta ${REJECTION_NOTE_MAX_LENGTH} caracteres.`,
  'note:invalid': 'Escribe el motivo con letras o números, sin caracteres invisibles.',
};

/** Message in Spanish for one rejected field of the shift forms. */
export function describeShiftIssue(issue: FieldIssue): string {
  return SHIFT_FIELD_MESSAGES[`${issue.field}:${issue.code}`] ?? describeFieldIssue(issue);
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
};

const DECISION_MESSAGES: Record<ApprovalRefusal, string> = {
  notAllowed: 'Solo la central o el titular aprueban la salida.',
  ownShift: 'Nadie aprueba ni rechaza su propia jornada: pídeselo a otra persona de la central.',
  readOnly: 'La distribuidora está en solo lectura: la jornada no puede cambiar.',
  notRequested: 'Esta jornada ya se aprobó o se rechazó. Vuelve a cargar la lista.',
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
  if (error instanceof ShiftNotFoundError) {
    return 'Esa jornada ya no está en la lista. Vuelve a cargarla.';
  }
  if (error instanceof InvalidInputError) {
    return error.issues[0] ? describeShiftIssue(error.issues[0]) : 'Revisa los datos.';
  }
  return describeTenancyError(error);
}
