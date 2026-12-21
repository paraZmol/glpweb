import type { ButtonVariant } from '@/components/common/button';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { statusAfterReactivation } from '@/domain/tenancy/listing';
import { isWritable } from '@/domain/tenancy/status';
import type { DistributorControl } from '@/domain/tenancy/types';
import type { ReviewAction } from '@/features/platform/review-actions';
import { formatLongDate } from '@/lib/format-date';

export type DecisionCopy = {
  label: string;
  variant: ButtonVariant;
  /** A delicate decision: its confirmation looks the same and starts on "Cancelar". */
  isDelicate: boolean;
  title: string;
  body: string;
  confirm: string;
  loading: string;
  done: string;
};

type Control = Pick<DistributorControl, 'status' | 'trialEndsAt'>;

const SHOWN_IF_APPROVED = 'Se muestra al público solo si su ficha está aprobada.';

/** What activating changes, said from where the distributor stands. */
function activateBody(control: Control, now: Date): string {
  if (control.status === 'pastDue') {
    return `Deja de tener un pago pendiente, sale de solo lectura y queda con el plan activo, sin fecha de fin. ${SHOWN_IF_APPROVED}`;
  }
  if (!isWritable(control, now)) {
    return `Sale de solo lectura y queda con el plan activo, sin fecha de fin. ${SHOWN_IF_APPROVED}`;
  }
  return `Termina su prueba gratis y queda con el plan activo, sin fecha de fin. ${SHOWN_IF_APPROVED}`;
}

/** What a suspended distributor returns to: its trial while it runs, otherwise the plan. */
function reactivateBody(control: Control, now: Date): string {
  const back =
    statusAfterReactivation(control, now) === 'trial'
      ? `Vuelve a su prueba gratis, que termina el ${formatLongDate(control.trialEndsAt, DEFAULT_TIMEZONE)}`
      : 'Vuelve con el plan activo, sin fecha de fin';
  return `${back}, y sale de solo lectura. Se muestra de nuevo solo si su ficha está aprobada.`;
}

/**
 * The words and the look of one decision of the platform on this distributor (PLAN 2.11 and
 * 9.2a). Activating leads when the distributor is read-only by its plan (an ended trial or a
 * pending payment); then approving steps back, so the screen keeps one primary action.
 * Approving says the platform looked at what was declared, nothing more: no text here calls a
 * distributor "verificada".
 */
export function decisionCopyOf(action: ReviewAction, control: Control, now: Date): DecisionCopy {
  const activateLeads = control.status !== 'suspended' && !isWritable(control, now);
  switch (action) {
    case 'approve':
      return {
        label: 'Aprobar',
        variant: activateLeads ? 'soft' : 'primary',
        isDelicate: false,
        title: '¿Aprobar esta ficha?',
        body: 'Aparecerá en el buscador y su página será pública mientras la distribuidora pueda operar. Aprobar dice que Hornilla revisó lo declarado, nada más.',
        confirm: 'Sí, aprobar',
        loading: 'Aprobando la ficha…',
        done: 'Ficha aprobada.',
      };
    case 'requestChanges':
      return {
        label: 'Pedir cambios',
        variant: 'line',
        isDelicate: false,
        title: 'Pedir cambios',
        body: 'La ficha no se muestra al público. Solo quien registró la distribuidora lee esta nota en su panel; el resto de su personal ve que pediste cambios.',
        confirm: 'Enviar nota',
        loading: 'Enviando la nota…',
        done: 'Nota enviada. La ficha queda sin mostrar.',
      };
    case 'activate':
      return {
        label: 'Activar plan',
        variant: activateLeads ? 'primary' : 'line',
        isDelicate: false,
        title: '¿Activar el plan de esta distribuidora?',
        body: activateBody(control, now),
        confirm: 'Sí, activar',
        loading: 'Activando el plan…',
        done: 'Plan activado.',
      };
    case 'markPastDue':
      return {
        label: 'Marcar pago pendiente',
        variant: 'danger',
        isDelicate: true,
        title: '¿Marcar un pago pendiente?',
        body: 'Queda en solo lectura y deja de verse en el buscador y en su enlace hasta que actives el plan otra vez. Su titular lee en su panel que hay un pago pendiente, sin montos; su central, solo que está en solo lectura por su plan con Hornilla.',
        confirm: 'Sí, marcar pago pendiente',
        loading: 'Marcando el pago pendiente…',
        done: 'Pago pendiente marcado.',
      };
    case 'suspend':
      return {
        label: 'Suspender',
        variant: 'danger',
        isDelicate: true,
        title: '¿Suspender esta distribuidora?',
        body: 'Queda en solo lectura para su personal y deja de verse en el buscador y en su enlace. La aprobación de su ficha se conserva.',
        confirm: 'Sí, suspender',
        loading: 'Suspendiendo…',
        done: 'Distribuidora suspendida.',
      };
    case 'reactivate':
      return {
        label: 'Reactivar',
        variant: 'line',
        isDelicate: false,
        title: '¿Reactivar esta distribuidora?',
        body: reactivateBody(control, now),
        confirm: 'Sí, reactivar',
        loading: 'Reactivando…',
        done: 'Distribuidora reactivada.',
      };
  }
}
