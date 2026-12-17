import { ArrowLeft } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useParams } from 'react-router';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { TextLink } from '@/components/common/text-link';
import { ShiftSummary } from '@/components/dispatch/shift-summary';
import { PageHeader, Panel } from '@/components/layout/page-header';
import type { Shift } from '@/domain/shifts/shift';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { useShift } from '@/features/shifts/use-office-shift';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { useLastReady } from '@/lib/use-last-ready';
import { useOnlineStatus } from '@/lib/use-online-status';
import { isSuspended, SuspendedNotice } from './read-only-notice';
import { SettlementSkeleton } from './settlement-skeleton';

// The settlement (form and view) is only needed here: loaded apart from the rest of the office.
const ShiftDetailBody = lazy(() => import('./shift-detail-body'));

const PLAN_READ_ONLY =
  'Tu distribuidora está en solo lectura: puedes ver la jornada, pero no liquidarla hasta regularizar el plan.';

function ShiftSkeleton() {
  return (
    <LoadingRegion label="Cargando la jornada" className="flex flex-col gap-6">
      <Bone className="h-8 w-64" />
      <Bone className="h-40 rounded-lg" />
      <SettlementSkeleton />
    </LoadingRegion>
  );
}

const BackLink = () => (
  <TextLink
    to={ROUTES.officeShifts}
    className="inline-flex min-h-11 items-center gap-1.5 self-start"
  >
    <ArrowLeft aria-hidden="true" className="size-4" />
    Jornadas
  </TextLink>
);

function leadOf(shift: Shift, isOwner: boolean): string {
  if (shift.status === 'closing') {
    return isOwner
      ? 'Cuenta lo que volvió a planta y el efectivo que recibiste. Al lado ves lo esperado.'
      : 'Volvió a planta y espera la liquidación del titular.';
  }
  if (shift.status === 'closed') return 'La jornada terminó y quedó liquidada.';
  return 'Quién salió, con qué vehículo y desde qué kilometraje.';
}

/**
 * `/central/jornadas/:shiftId` (PLAN 5.5): one shift. The owner settles a shift that came back
 * ("por liquidar") or reads its settlement once closed; the dispatcher sees where it stands and
 * nothing of its money (glp-domain §6.14).
 */
export function ShiftPage() {
  usePageTitle('Jornada');
  const { shiftId = '' } = useParams();
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const distributorId = current.status === 'ready' ? current.distributor.id : null;
  const resource = useShift(distributorId, shiftId);
  const shift = useLastReady(resource, distributorId).data;
  if (current.status !== 'ready') return <ShiftSkeleton />;

  const { distributor, membership, isWritable } = current;
  const isOwner = membership.role === 'owner';
  if (resource.status === 'error' && !shift) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <ErrorState
          titleLevel={1}
          title={isOnline ? 'No pudimos cargar la jornada.' : 'Sin conexión.'}
          description={
            !isOnline || resource.error instanceof OfflineError
              ? 'Para ver la jornada necesitas internet. Vuelve a intentar cuando regrese la señal.'
              : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
          }
          error={resource.error}
          onRetry={resource.reload}
          className="rounded-lg"
        />
      </div>
    );
  }
  if (resource.status === 'ready' && resource.data === null) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <Panel dense>
          <EmptyState
            title="No encontramos esta jornada."
            description="Puede que el enlace esté incompleto. Vuelve a Jornadas para ver las abiertas."
          />
        </Panel>
      </div>
    );
  }
  if (!shift) return <ShiftSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackLink />
        <PageHeader dense title={`Jornada de ${shift.driverName}.`} lead={leadOf(shift, isOwner)} />
      </div>
      {!isWritable && shift.status === 'closing' && isOwner && (
        <InlineAlert tone="info">
          {isSuspended(distributor.status) ? <SuspendedNotice /> : PLAN_READ_ONLY}
        </InlineAlert>
      )}
      <ShiftSummary shift={shift} />
      <Suspense fallback={<SettlementSkeleton />}>
        <ShiftDetailBody
          distributorId={distributor.id}
          currency={distributor.currency}
          shift={shift}
          actor={{ uid: session.uid, role: membership.role }}
          isWritable={isWritable}
          onSettled={resource.reload}
        />
      </Suspense>
    </div>
  );
}
