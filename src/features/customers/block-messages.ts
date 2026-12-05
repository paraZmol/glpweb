import {
  BLOCK_REASON_MAX_LENGTH,
  type BlockRefusal,
  CustomerBlockError,
} from '../../domain/customers/blocking';
import { describeTenancyError } from '../tenancy/tenancy-messages';

// Texts of blocking an account (PLAN 4.4), for the office. The account itself never reads any
// of them: its refused order says only that it could not be sent (order-refusal.ts).

const REFUSAL_MESSAGES: Record<BlockRefusal, string> = {
  notAllowed: 'Solo el titular o la central pueden bloquear o desbloquear una cuenta.',
  readOnly: 'La distribuidora está en solo lectura: por ahora no se puede desbloquear una cuenta.',
  noAccount: 'Este pedido se tomó por teléfono: no hay una cuenta que bloquear.',
  invalidReason: `Escribe el motivo con letras o números, hasta ${BLOCK_REASON_MAX_LENGTH} caracteres, o déjalo vacío.`,
};

/** Message in Spanish for anything blocking or unblocking can throw. */
export function describeBlockError(error: unknown): string {
  if (error instanceof CustomerBlockError) return REFUSAL_MESSAGES[error.reason];
  return describeTenancyError(error);
}

/**
 * What the office reads before blocking, and under the reason field. It says what the block
 * does and does not do, and that the reason is a record about a person.
 */
export const BLOCK_COPY = {
  question: '¿Bloquear esta cuenta?',
  effect:
    'Ya no podrá hacerte pedidos desde la aplicación. Puede seguir pidiéndote por teléfono, y la cuenta no recibe ningún aviso del bloqueo.',
  reasonLabel: 'Motivo (opcional; no se muestra en la app, pero la persona puede pedir una copia)',
  reasonHint:
    'Escribe solo lo que pasó con los pedidos. No anotes datos de la persona ni opiniones sobre ella.',
  confirm: 'Bloquear cuenta',
  done: 'Cuenta bloqueada.',
  unblockQuestion: '¿Desbloquear esta cuenta?',
  unblockEffect: 'Podrá volver a hacerte pedidos desde la aplicación.',
  unblockConfirm: 'Desbloquear',
  unblocked: 'Cuenta desbloqueada.',
  deletedAccount: 'Cuenta eliminada',
} as const;
