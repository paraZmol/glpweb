import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { ShiftPause } from '@/components/driver/shift-pause';
import { PageHeader } from '@/components/layout/page-header';
import { InstallCard } from '@/components/pwa/install-card';
import type { Shift } from '@/domain/shifts/shift';
import { isShiftOut } from '@/domain/shifts/status';
import { useAccount } from '@/features/account/account-context';
import { useLiveOwnShift } from '@/features/shifts/use-live-shifts';
import { usePageTitle } from '@/lib/page-title';
import { useLastSeen } from '@/lib/use-last-seen';
import { useIsDesktop } from '@/lib/use-media-query';
import { announceShiftDecision } from './announce-shift-decision';
import { DeliveryDesk } from './delivery-desk';
import { IdleShift } from './idle-shift';
import { DriverReadOnlyNotice } from './read-only-notice';

function DriverHomeSkeleton() {
  return (
    <LoadingRegion label="Cargando tu reparto" className="flex flex-col gap-6">
      <Bone className="h-10 w-3/4 max-w-sm" />
      <Bone className="h-64 max-w-2xl rounded-lg" />
    </LoadingRegion>
  );
}

/**
 * Home of the driver (PLAN 4.5, 5.3): out on a shift, the order in hand or the orders to take,
 * with pause and the way to end the shift; paused, the order in hand and no new ones; otherwise
 * where the shift stands and what to do next. Driver ambient: 2 px ink contours, big targets, no
 * photos and no ring; the brand stays out of the way (ui-system §13).
 */
export function DriverHomePage() {
  usePageTitle('Reparto');
  const { current, session } = useAccount();
  const d = current.status === 'ready' ? current.distributor.id : null;
  const resource = useLiveOwnShift(d, session.uid, announceShiftDecision);
  const { data: shift, seenAt } = useLastSeen(resource, d);
  const isDesktop = useIsDesktop();
  if (current.status !== 'ready') return <DriverHomeSkeleton />;

  const { distributor, isWritable } = current;
  const isOut = shift ? isShiftOut(shift.status) : false;
  // One key wherever it lands: pausing or resuming moves it, never mounts a new one (its line
  // that confirms the change stays).
  const pause = (out: Shift) => (
    <ShiftPause
      key="pause"
      shift={out}
      distributorId={distributor.id}
      uid={session.uid}
      isWritable={isWritable}
      onChanged={resource.reload}
      showEnd
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={isOut || shift === undefined ? 'Tu reparto.' : 'Sin jornada aprobada.'}
        // On a phone the top bar already names the distributor: the order keeps the room.
        lead={isDesktop ? `Repartes para ${distributor.name}.` : undefined}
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
      ) : shift && isOut ? (
        <>
          {/* Paused, that comes first; out, the order or the list is the protagonist. */}
          {shift.status === 'paused' && pause(shift)}
          <DeliveryDesk
            distributor={distributor}
            uid={session.uid}
            isWritable={isWritable}
            approvedLoad={shift.approvedLoad}
            takesOrders={shift.status === 'approved'}
          />
          {shift.status === 'approved' && pause(shift)}
        </>
      ) : (
        <>
          <IdleShift
            shift={shift}
            distributor={distributor}
            isWritable={isWritable}
            seenAt={seenAt}
            onReload={resource.reload}
          />
          {/* Before going out, never during a delivery (PLAN 7.1). */}
          <InstallCard place="driver" />
        </>
      )}
    </div>
  );
}
