import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import { OfflineError } from '@/domain/tenancy/errors';
import type { OfficeActor } from '@/features/customers/block-actions';
import { useBlockedAccounts } from '@/features/customers/use-blocked-customers';
import { useOnlineStatus } from '@/lib/use-online-status';
import { BlockedAccountRow } from './blocked-account-row';

type BlockedAccountsListProps = {
  distributorId: string;
  actor: OfficeActor;
  canWrite: boolean;
};

/**
 * "Cuentas bloqueadas" (PLAN 4.4): the accounts this distributor stopped from ordering by app,
 * with the name of the contact of the order they were decided from. Read when it opens, not live.
 * Cost: one read per block and per contact, plus 1 by the rules per query.
 */
export function BlockedAccountsList({ distributorId, actor, canWrite }: BlockedAccountsListProps) {
  const blocked = useBlockedAccounts(distributorId);
  const isOnline = useOnlineStatus();
  if (blocked.status === 'error') {
    return (
      <ErrorState
        title={isOnline ? 'No pudimos cargar las cuentas bloqueadas.' : 'Sin conexión.'}
        description={
          !isOnline || blocked.error instanceof OfflineError
            ? 'Para ver las cuentas bloqueadas necesitas internet. Vuelve a intentar cuando regrese la señal.'
            : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
        }
        onRetry={blocked.reload}
        error={blocked.error}
        className="rounded-lg"
      />
    );
  }
  if (blocked.status !== 'ready') {
    return (
      <LoadingRegion label="Cargando las cuentas bloqueadas" className="flex flex-col gap-3">
        <Bone className="h-20 rounded-lg" />
        <Bone className="h-20 rounded-lg" />
      </LoadingRegion>
    );
  }
  if (blocked.data.length === 0) {
    return (
      <Panel dense>
        <EmptyState
          title="No hay cuentas bloqueadas."
          description="Para bloquear una, abre un pedido de la app y elige «Bloquear cuenta». Una cuenta bloqueada ya no puede pedirte desde la aplicación."
        />
      </Panel>
    );
  }
  return (
    <Panel dense>
      <ul aria-label="Cuentas bloqueadas" className="flex flex-col divide-y">
        {blocked.data.map((account) => (
          <BlockedAccountRow
            key={account.block.customerUid}
            distributorId={distributorId}
            account={account}
            actor={actor}
            canWrite={canWrite}
            onUnblocked={blocked.reload}
          />
        ))}
      </ul>
    </Panel>
  );
}
