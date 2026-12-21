import { useState } from 'react';
import { ButtonLink } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { type PlanNotice, planNoticeOf } from '@/domain/tenancy/status-summary';
import type { Distributor } from '@/domain/tenancy/types';
import { calendarDaysSince, formatLongDate } from '@/lib/format-date';
import { ROUTES } from '@/lib/routes';

export type Audience = 'owner' | 'staff';

/** What read-only costs, said in full (docs/legal/terminos.md §10): one short line each. */
export const READ_ONLY_COSTS = [
  'No recibe pedidos',
  'No aparece en el buscador ni en su enlace',
  'No se pueden cambiar sus datos',
] as const;

const ASK_OWNER = 'Para seguir operando, habla con la persona titular de tu distribuidora.';
const ASK_HORNILLA = 'Para activar el plan, escribe a Hornilla.';

/** "termina hoy", "termina mañana" or "termina el 24 de diciembre de 2026", by the calendar. */
export function trialEndPhrase(endsAt: Date, now: Date): string {
  const days = calendarDaysSince(endsAt, now, DEFAULT_TIMEZONE);
  if (days === 0) return 'termina hoy';
  if (days === -1) return 'termina mañana';
  return `termina el ${formatLongDate(endsAt, DEFAULT_TIMEZONE)}`;
}

/**
 * The first line of the notice and the words that lead to the list of what read-only costs,
 * per notice and audience (PLAN 9.3a). The dispatcher is never told of a pending payment: for an
 * owner who is a person, that is an economic detail of theirs (docs/legal/avisos-pedidos.md §10.3).
 */
export function planNoticeText(
  notice: PlanNotice,
  audience: Audience,
  now: Date,
): { title: string; lead: string } {
  const whose = audience === 'owner' ? 'Tu' : 'La';
  switch (notice.kind) {
    case 'trialEnding':
      return {
        title: `${whose} prueba gratis ${trialEndPhrase(notice.endsAt, now)}.`,
        lead: 'Cuando termine, tu distribuidora queda en solo lectura:',
      };
    case 'trialOver':
      return {
        title: `${whose} prueba gratis terminó y tu distribuidora está en solo lectura.`,
        lead: 'Puedes ver todo, pero:',
      };
    case 'pastDue':
      return {
        title:
          audience === 'owner'
            ? 'Hay un pago pendiente de tu plan y tu distribuidora está en solo lectura.'
            : 'Tu distribuidora está en solo lectura por su plan con Hornilla.',
        lead: 'Puedes ver todo, pero:',
      };
  }
}

/**
 * The way out says whom to ask, never an amount, a price or how to pay: the owner writes to
 * Hornilla through the same channel as a suspension; the dispatcher talks to its owner.
 */
function WayOut({ audience }: { audience: Audience }) {
  if (audience === 'staff') return <p className="mt-2">{ASK_OWNER}</p>;
  return (
    <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <p>{ASK_HORNILLA}</p>
      <ButtonLink to={ROUTES.contact} variant="line" size="sm" className="w-full sm:w-auto">
        Escribir a Hornilla
      </ButtonLink>
    </div>
  );
}

type PlanNoticeProps = { distributor: Distributor; audience: Audience };

/**
 * The trial ends within a week, it is over, or a payment is pending (PLAN 9.3a). It cannot be
 * closed: it is the reason the office is (or is about to be) read-only; remembering a dismissal
 * would store something on the device for nothing. A suspension has its own notice
 * (`SuspendedNotice`), so it renders nothing then. Pausa while the trial runs, alerta once the
 * office is read-only, like the plan chip. Agrees with docs/legal/terminos.md §10 and
 * docs/legal/avisos-pedidos.md §10: change them together.
 */
export function OfficePlanNotice({ distributor, audience }: PlanNoticeProps) {
  // Judged once when the notice appears, like the plan chip beside the title.
  const [now] = useState(() => new Date());
  const notice = planNoticeOf(distributor, now);
  if (notice === null) return null;
  const { title, lead } = planNoticeText(notice, audience, now);
  return (
    <section aria-label="Aviso de tu plan">
      <InlineAlert
        tone={notice.kind === 'trialEnding' ? 'warning' : 'danger'}
        className="font-normal"
      >
        <p className="font-bold">{title}</p>
        <p className="mt-1">{lead}</p>
        <ul className="mt-1 list-disc pl-5 lg:flex lg:flex-wrap lg:gap-x-8">
          {READ_ONLY_COSTS.map((cost) => (
            <li key={cost}>{cost}</li>
          ))}
        </ul>
        <WayOut audience={audience} />
      </InlineAlert>
    </section>
  );
}
