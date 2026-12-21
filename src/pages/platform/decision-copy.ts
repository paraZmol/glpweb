import type { ButtonVariant } from '@/components/common/button';
import type { ReviewAction } from '@/features/platform/review-actions';

type Copy = {
  label: string;
  variant: ButtonVariant;
  title: string;
  body: string;
  confirm: string;
  loading: string;
  done: string;
};

// PLAN 2.11 and 9.2a. Approving says the platform looked at what was declared, nothing more: no text
// here calls a distributor "verificada".
export const DECISION_COPY: Record<ReviewAction, Copy> = {
  approve: {
    label: 'Aprobar',
    variant: 'primary',
    title: '¿Aprobar esta ficha?',
    body: 'Aparecerá en el buscador y su página será pública mientras la distribuidora pueda operar. Aprobar dice que Hornilla revisó lo declarado, nada más.',
    confirm: 'Sí, aprobar',
    loading: 'Aprobando la ficha…',
    done: 'Ficha aprobada.',
  },
  requestChanges: {
    label: 'Pedir cambios',
    variant: 'line',
    title: 'Pedir cambios',
    body: 'La ficha no se muestra al público. Solo quien registró la distribuidora lee esta nota en su panel; el resto de su personal ve que pediste cambios.',
    confirm: 'Enviar nota',
    loading: 'Enviando la nota…',
    done: 'Nota enviada. La ficha queda sin mostrar.',
  },
  activate: {
    label: 'Activar plan',
    variant: 'line',
    title: '¿Activar el plan de esta distribuidora?',
    body: 'Queda con el plan activo y opera sin fecha de fin; si tenía un pago pendiente, sale de solo lectura. Se muestra al público solo si su ficha está aprobada.',
    confirm: 'Sí, activar',
    loading: 'Activando el plan…',
    done: 'Plan activado.',
  },
  markPastDue: {
    label: 'Marcar pago pendiente',
    variant: 'line',
    title: '¿Marcar un pago pendiente?',
    body: 'Queda en solo lectura y deja de verse en el buscador y en su enlace hasta que actives el plan otra vez. Su titular lee en su panel que hay un pago pendiente, sin montos; su central, solo que está en solo lectura por su plan con Hornilla.',
    confirm: 'Sí, marcar pago pendiente',
    loading: 'Marcando el pago pendiente…',
    done: 'Pago pendiente marcado.',
  },
  suspend: {
    label: 'Suspender',
    variant: 'line',
    title: '¿Suspender esta distribuidora?',
    body: 'Queda en solo lectura para su personal y deja de verse en el buscador y en su enlace. La aprobación de su ficha se conserva.',
    confirm: 'Sí, suspender',
    loading: 'Suspendiendo…',
    done: 'Distribuidora suspendida.',
  },
  reactivate: {
    label: 'Reactivar',
    variant: 'line',
    title: '¿Reactivar esta distribuidora?',
    body: 'Vuelve a operar: en su prueba si todavía corre, o como activa. Se muestra de nuevo solo si su ficha está aprobada.',
    confirm: 'Sí, reactivar',
    loading: 'Reactivando…',
    done: 'Distribuidora reactivada.',
  },
};
