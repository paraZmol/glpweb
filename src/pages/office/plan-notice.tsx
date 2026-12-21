import { useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextLink } from '@/components/common/text-link';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { type PlanNotice, planNoticeOf } from '@/domain/tenancy/status-summary';
import type { Distributor } from '@/domain/tenancy/types';
import { formatDate } from '@/lib/format-date';
import { ROUTES } from '@/lib/routes';

export type Audience = 'owner' | 'staff';

// What read-only costs, said in full: no orders, out of the search and of its link, no changes
// (docs/legal/terminos.md §10).
const WHILE_READ_ONLY =
  'puedes ver todo, pero no recibe pedidos ni aparece en el buscador ni en su enlace, y no puedes registrar cambios.';
const AFTER_TRIAL =
  'tu distribuidora queda en solo lectura: no recibe pedidos, no aparece en el buscador ni en su enlace, y no se pueden cambiar sus datos.';
const ASK_OWNER = 'Para seguir operando, habla con quien es titular de tu distribuidora.';

/**
 * What the notice says before the way out, per notice and audience (PLAN 9.3a). The days left
 * are not repeated: the plan chip right above it already says them; the notice says the date.
 * The dispatcher is never told of a pending payment: for an owner who is a person, that is
 * an economic detail of theirs (docs/legal/avisos-pedidos.md §10.3).
 */
export function planNoticeText(notice: PlanNotice, audience: Audience): string {
  const isOwner = audience === 'owner';
  switch (notice.kind) {
    case 'trialEnding': {
      const day = formatDate(notice.endsAt, DEFAULT_TIMEZONE);
      return `${isOwner ? 'Tu' : 'La'} prueba gratis termina el ${day}. Cuando termine, ${AFTER_TRIAL}`;
    }
    case 'trialOver':
      return `${isOwner ? 'Tu' : 'La'} prueba gratis terminó y tu distribuidora está en solo lectura: ${WHILE_READ_ONLY}`;
    case 'pastDue':
      return isOwner
        ? `Hay un pago pendiente de tu plan y tu distribuidora está en solo lectura: ${WHILE_READ_ONLY}`
        : `Tu distribuidora está en solo lectura por su plan con Hornilla: ${WHILE_READ_ONLY}`;
  }
}

/**
 * The way out says whom to ask, never an amount, a price or how to pay: the owner writes to
 * Hornilla through the same channel as a suspension; the dispatcher talks to its owner.
 */
function WayOut({ audience }: { audience: Audience }) {
  if (audience === 'staff') return <> {ASK_OWNER}</>;
  return (
    <>
      {' '}
      Para activar el plan, escribe a Hornilla desde{' '}
      <TextLink to={ROUTES.contact} className="text-current">
        Contacto y reclamos
      </TextLink>
      .
    </>
  );
}

type PlanNoticeProps = { distributor: Distributor; audience: Audience };

/**
 * The trial ends within a week, it is over, or a payment is pending (PLAN 9.3a). It cannot be
 * closed: it is the reason the office is (or is about to be) read-only; remembering a dismissal
 * would store something on the device for nothing. A suspension has its own notice
 * (`SuspendedNotice`), so it renders nothing then. Agrees with docs/legal/terminos.md §10 and
 * docs/legal/avisos-pedidos.md §10: change them together.
 */
export function OfficePlanNotice({ distributor, audience }: PlanNoticeProps) {
  // Judged once when the notice appears, like the plan chip beside the title.
  const [now] = useState(() => new Date());
  const notice = planNoticeOf(distributor, now);
  if (notice === null) return null;
  return (
    <InlineAlert tone={notice.kind === 'trialEnding' ? 'warning' : 'info'}>
      {planNoticeText(notice, audience)}
      <WayOut audience={audience} />
    </InlineAlert>
  );
}
