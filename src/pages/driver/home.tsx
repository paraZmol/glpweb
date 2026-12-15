import { ClipboardCheck, Clock } from 'lucide-react';
import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { CallCentral } from '@/components/driver/call-central';
import { DriverPanel } from '@/components/driver/driver-panel';
import { PageHeader } from '@/components/layout/page-header';
import { RefreshLine } from '@/components/orders/refresh-line';
import { takesOrders } from '@/domain/shifts/status';
import { useAccount } from '@/features/account/account-context';
import { useLatestShift } from '@/features/shifts/use-shifts';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';
import { announceShiftDecision } from './announce-shift-decision';
import { DeliveryDesk } from './delivery-desk';
import { DriverReadOnlyNotice } from './read-only-notice';

function DriverHomeSkeleton() {
  return (
    <LoadingRegion label="Cargando tu reparto" className="flex flex-col gap-6">
      <Bone className="h-10 w-3/4 max-w-sm" />
      <Bone className="h-64 max-w-2xl rounded-lg" />
    </LoadingRegion>
  );
}

const GO_TO_SHIFT = (label: string) => (
  <ButtonLink to={ROUTES.driverShift} variant="ink" size="lg" className="h-14 rounded-lg">
    <ClipboardCheck aria-hidden="true" />
    {label}
  </ButtonLink>
);

/**
 * Home of the driver (PLAN 4.5): without an approved shift it says so and leads to the shift;
 * with one, the order in hand or the orders to take. Driver ambient: 2 px ink contours, big
 * targets, no photos and no ring; the brand stays out of the way (ui-system §13).
 */
export function DriverHomePage() {
  usePageTitle('Reparto');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const d = current.status === 'ready' ? current.distributor.id : null;
  const resource = useLatestShift(d, session.uid, announceShiftDecision);
  const { data: shift, seenAt } = useLastSeen(resource, d);
  if (current.status !== 'ready') return <DriverHomeSkeleton />;

  const { distributor, isWritable } = current;
  const canWork = shift ? takesOrders(shift.status) : false;
  let waiting: { title: string; text: string } | null = null;
  if (shift?.status === 'requested') {
    waiting = {
      title: 'Tu jornada espera aprobación.',
      text: 'Cuando la central la apruebe, aquí ves los pedidos por tomar; te avisamos al instante, sin que toques nada.',
    };
  } else if (shift?.status === 'paused') {
    waiting = {
      title: 'Tu jornada está en pausa.',
      text: 'No puedes tomar pedidos mientras dure.',
    };
  } else if (shift?.status === 'rejected') {
    waiting = {
      title: 'La central no aprobó tu salida.',
      text: shift.rejectionNote ? `Motivo: ${shift.rejectionNote}` : 'Revisa tu jornada.',
    };
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={canWork || shift === undefined ? 'Tu reparto.' : 'Sin jornada aprobada.'}
        lead={`Repartes para ${distributor.name}.`}
      />
      {!isWritable && <DriverReadOnlyNotice distributor={distributor} />}
      {resource.status === 'error' && shift === undefined ? (
        <ErrorState
          title="No pudimos cargar tu jornada."
          description="Revisa la señal y vuelve a intentar."
          onRetry={resource.reload}
          error={resource.error}
          className="max-w-2xl rounded-lg"
        />
      ) : shift === undefined ? (
        <DriverHomeSkeleton />
      ) : canWork ? (
        <DeliveryDesk
          distributor={distributor}
          uid={session.uid}
          isWritable={isWritable}
          approvedLoad={shift?.approvedLoad ?? null}
        />
      ) : (
        <DriverPanel label="Jornada" className="max-w-2xl">
          <EmptyState
            symbol={<Clock aria-hidden="true" className="size-12" />}
            title={waiting?.title ?? 'Todavía no abriste tu jornada.'}
            description={
              waiting?.text ??
              'Para tomar pedidos, declara tu vehículo y tu carga. La central la aprueba y empiezas.'
            }
            action={
              <div className="flex flex-col items-start gap-3">
                {isWritable || shift?.status === 'requested'
                  ? GO_TO_SHIFT(shift?.status === 'requested' ? 'Ver mi jornada' : 'Abrir jornada')
                  : null}
                <CallCentral phone={distributor.contactPhone} className="w-full sm:w-auto" />
                {shift?.status === 'requested' && (
                  <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={resource.reload} />
                )}
              </div>
            }
          />
        </DriverPanel>
      )}
    </div>
  );
}
