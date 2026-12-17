import { AppShell } from '@/components/layout/app-shell';
import { RequireAccess } from '@/components/layout/require-access';
import { useLiveDistributor } from '@/features/tenancy/live-distributor';

// The guard and the frame of the office, apart from its screens: a screen that loads on its own
// (reports, shifts, promotions, team) does not bring the code of every other one with it.

export const OfficeGate = () => <RequireAccess gate="office" />;

/** Every screen of the office follows its distributor live while it is open (PLAN 2.11). */
export function OfficeShell() {
  useLiveDistributor();
  return <AppShell area="office" />;
}
