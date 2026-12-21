import { useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextLink } from '@/components/common/text-link';
import { type PlanNotice, planNoticeOf } from '@/domain/tenancy/status-summary';
import type { Distributor } from '@/domain/tenancy/types';
import { ROUTES } from '@/lib/routes';

type Audience = 'owner' | 'staff';

const READ_ONLY =
  'tu distribuidora está en solo lectura: puedes ver todo, pero no recibe pedidos ni puedes registrar cambios.';
const AFTER_TRIAL =
  'tu distribuidora queda en solo lectura: no recibe pedidos ni se pueden cambiar sus datos.';
const ASK_OWNER = 'Para seguir operando, habla con quien es titular de tu distribuidora.';

/**
 * What the notice says before the way out, per notice and audience (PLAN 9.3a). The days left
 * are not repeated: the plan chip right above it already says them.
 */
export function planNoticeText(notice: PlanNotice, audience: Audience): string {
  const isOwner = audience === 'owner';
  switch (notice.kind) {
    case 'trialEnding':
      return isOwner
        ? `Cuando termine tu prueba gratis, ${AFTER_TRIAL}`
        : `Cuando termine la prueba gratis, ${AFTER_TRIAL}`;
    case 'trialOver':
      return isOwner
        ? `Tu prueba gratis terminó y ${READ_ONLY}`
        : `La prueba gratis terminó y ${READ_ONLY}`;
    case 'pastDue':
      return isOwner
        ? `Hay un pago pendiente de tu plan y ${READ_ONLY}`
        : `Hay un pago pendiente del plan y ${READ_ONLY}`;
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
