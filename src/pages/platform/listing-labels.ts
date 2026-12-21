import type { SystemState } from '@/components/common/state-chip';
import {
  type ListingState,
  PLATFORM_LIST_FILTERS,
  type PlatformListFilter,
} from '@/domain/tenancy/listing';
import { DEFAULT_TIMEZONE, TRIAL_ENDING_DAYS } from '@/domain/tenancy/constants';
import { trialDaysLeft } from '@/domain/tenancy/status';
import type { DistributorControl, DistributorStatus } from '@/domain/tenancy/types';
import { calendarDaysSince, formatDate } from '@/lib/format-date';
import { ROUTES } from '@/lib/routes';

// PLAN 2.11. The platform looks at what was declared: no label here says "verificada".
export const LISTING_LABELS: Record<ListingState, { text: string; state: SystemState }> = {
  inReview: { text: 'Sin revisar', state: 'paused' },
  changesRequested: { text: 'Con cambios pedidos', state: 'danger' },
  correctionsSent: { text: 'Correcciones enviadas', state: 'paused' },
  listed: { text: 'Aprobada y visible', state: 'free' },
  notOperating: { text: 'Aprobada, sin operar', state: 'offline' },
};

export const PLAN_LABELS: Record<DistributorStatus, string> = {
  trial: 'En prueba',
  active: 'Plan activo',
  pastDue: 'Pago pendiente',
  suspended: 'Suspendida',
};

type TrialControl = Pick<DistributorControl, 'status' | 'trialEndsAt'>;

/** "Terminó hoy", "Terminó ayer" or "Terminó hace 3 días", by the calendar of the business. */
function endedAgo(trialEndsAt: Date, now: Date): string {
  const days = calendarDaysSince(trialEndsAt, now, DEFAULT_TIMEZONE);
  if (days <= 0) return 'Terminó hoy';
  return days === 1 ? 'Terminó ayer' : `Terminó hace ${days} días`;
}

/**
 * A row of "Pruebas por vencer" (PLAN 9.1a): the days of trial left, or how long ago it ended.
 * Pausa while it runs, alerta once over, like the plan chip of the office.
 */
export function trialLeftLabel(
  control: TrialControl,
  now: Date,
): { text: string; state: SystemState } {
  const daysLeft = trialDaysLeft(control, now);
  if (daysLeft === 0) return { text: endedAgo(control.trialEndsAt, now), state: 'danger' };
  return { text: daysLeft === 1 ? 'Queda 1 día' : `Quedan ${daysLeft} días`, state: 'paused' };
}

/** The day the trial ends ("Termina el 24 dic 2026"), or ended ("Terminó el 18 dic 2026"). */
export function trialEndLine({ trialEndsAt }: Pick<DistributorControl, 'trialEndsAt'>, now: Date) {
  const day = formatDate(trialEndsAt, DEFAULT_TIMEZONE);
  return trialEndsAt.getTime() > now.getTime() ? `Termina el ${day}` : `Terminó el ${day}`;
}

interface FilterCopy {
  /** Value of `?estado=` in the address; the first list needs none. */
  param: string | null;
  tab: string;
  title: string;
  lead: string;
  empty: { title: string; description: string };
}

export const FILTER_COPY: Record<PlatformListFilter, FilterCopy> = {
  inReview: {
    param: null,
    tab: 'En revisión',
    title: 'Altas pendientes.',
    lead: 'Distribuidoras que esperan la revisión de Hornilla antes de aparecer en el buscador.',
    empty: {
      title: 'No hay altas pendientes.',
      description:
        'Cuando alguien registre una distribuidora, o cambie su nombre, un teléfono o su dirección, va a aparecer aquí para revisarla.',
    },
  },
  approved: {
    param: 'aprobadas',
    tab: 'Aprobadas',
    title: 'Distribuidoras aprobadas.',
    lead: 'Las que Hornilla ya revisó, también las que hoy no operan.',
    empty: {
      title: 'Todavía no hay distribuidoras aprobadas.',
      description: 'Cuando apruebes un alta va a aparecer aquí.',
    },
  },
  trialEnding: {
    param: 'por-vencer',
    tab: 'Pruebas por vencer',
    title: 'Pruebas por vencer.',
    lead: `Las que terminan su prueba en ${TRIAL_ENDING_DAYS} días o menos, y las que ya la terminaron.`,
    empty: {
      title: 'No hay pruebas por vencer.',
      description: `Cuando a una distribuidora le queden ${TRIAL_ENDING_DAYS} días de prueba va a aparecer aquí.`,
    },
  },
  suspended: {
    param: 'suspendidas',
    tab: 'Suspendidas',
    title: 'Distribuidoras suspendidas.',
    lead: 'Las que están en solo lectura por decisión de Hornilla.',
    empty: {
      title: 'No hay distribuidoras suspendidas.',
      description: 'Cuando suspendas una va a aparecer aquí, para poder reactivarla.',
    },
  },
};

const FILTER_PARAM = 'estado';

/** The list the address asks for; anything unknown is the first one. */
export function filterOf(search: URLSearchParams): PlatformListFilter {
  const asked = search.get(FILTER_PARAM);
  return PLATFORM_LIST_FILTERS.find((filter) => FILTER_COPY[filter].param === asked) ?? 'inReview';
}

/** The `?estado=…` that keeps a list selected while a distributor is open; empty for the first. */
export function searchOf(filter: PlatformListFilter): string {
  const { param } = FILTER_COPY[filter];
  return param === null ? '' : `?${FILTER_PARAM}=${param}`;
}

/** Address of one list of the platform panel. */
export function platformListPath(filter: PlatformListFilter): string {
  return `${ROUTES.platformHome}${searchOf(filter)}`;
}

/** Told to a listing opened from a row: "back" returns to that list as it was left. */
export const FROM_LIST_STATE = { fromList: true } as const;

export function isFromList(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'fromList' in state;
}
