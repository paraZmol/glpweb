import { useState } from 'react';
import { StateChip, type SystemState } from '@/components/common/state-chip';
import { TRIAL_ENDING_DAYS } from '@/domain/tenancy/constants';
import { type PlanSummary, planSummaryOf } from '@/domain/tenancy/status-summary';
import type { Distributor } from '@/domain/tenancy/types';
import type { Audience } from './plan-notice';

function describe(summary: PlanSummary, audience: Audience): { state: SystemState; text: string } {
  switch (summary.kind) {
    case 'trial':
      return {
        state: 'free',
        text:
          summary.daysLeft === 1
            ? 'Prueba gratis · queda 1 día'
            : `Prueba gratis · quedan ${summary.daysLeft} días`,
      };
    case 'trialOver':
      return { state: 'danger', text: 'Prueba terminada' };
    case 'active':
      return { state: 'free', text: 'Plan activo' };
    case 'pastDue':
      // Read-only, like an ended trial: the same alert as its notice. Only the owner reads that a
      // payment is pending: for an owner who is a person, it is an economic detail of theirs
      // (docs/legal/avisos-pedidos.md §10.3).
      return { state: 'danger', text: audience === 'owner' ? 'Pago pendiente' : 'Solo lectura' };
    case 'suspended':
      return { state: 'danger', text: 'Suspendida' };
  }
}

type PlanChipProps = { distributor: Distributor; audience: Audience };

/**
 * Where the plan of the distributor stands, as a system state chip (glyph and words). Not while
 * the trial ends within a week: the notice of the plan right below says the day, in the same
 * tone, and a chip counting the days above it would say it twice and push the shortcuts down.
 */
export function PlanChip({ distributor, audience }: PlanChipProps) {
  // Judged once when the chip appears: the day does not change under the reader.
  const [now] = useState(() => new Date());
  const summary = planSummaryOf(distributor, now);
  if (summary.kind === 'trial' && summary.daysLeft <= TRIAL_ENDING_DAYS) return null;
  const { state, text } = describe(summary, audience);
  return (
    <StateChip state={state} className="tabular-nums">
      {text}
    </StateChip>
  );
}
