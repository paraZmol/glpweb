import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { OpenShiftForm } from '@/components/driver/open-shift-form';
import type { Product } from '@/domain/catalog/product';
import { useHelpers } from '@/features/staff/use-staff';
import { useVehicles } from '@/features/vehicles/use-vehicles';
import { ROUTES } from '@/lib/routes';
import type { ReloadableResource } from '@/lib/use-async-resource';

type OpenFlowProps = {
  distributorId: string;
  driverUid: string;
  /** The catalogue the screen already read: the shift card names the products with it too. */
  catalog: ReloadableResource<Product[]>;
  onOpened: () => void;
};

/**
 * Reads what the form chooses from (vehicles in use, helpers still there, products on sale) and
 * gives the form once they are in. Without a vehicle or a product there is nothing to declare.
 */
export function OpenFlow({ distributorId, driverUid, catalog, onOpened }: OpenFlowProps) {
  const vehicles = useVehicles(distributorId);
  const helpers = useHelpers(distributorId);
  const failed = [vehicles, helpers, catalog].find((resource) => resource.status === 'error');
  if (failed) {
    return (
      <ErrorState
        title="No pudimos cargar tus opciones."
        description="Revisa la señal y vuelve a intentar."
        onRetry={failed.reload}
        error={failed.error}
        className="rounded-lg"
      />
    );
  }
  if (vehicles.status !== 'ready' || helpers.status !== 'ready' || catalog.status !== 'ready') {
    return (
      <LoadingRegion label="Cargando vehículos y productos" className="flex flex-col gap-4">
        <Bone className="h-16 w-full rounded-lg" />
        <Bone className="h-16 w-full rounded-lg" />
        <Bone className="h-14 w-full rounded-lg" />
      </LoadingRegion>
    );
  }
  const usable = vehicles.data.filter((vehicle) => vehicle.active);
  const onSale = catalog.data.filter((product) => product.active);
  if (usable.length === 0 || onSale.length === 0) {
    return (
      <EmptyState
        title={usable.length === 0 ? 'No hay vehículos en uso.' : 'No hay productos a la venta.'}
        description="Avisa a la central: ella los registra y después puedes abrir tu jornada."
        action={
          <ButtonLink to={ROUTES.driverHome} variant="line" size="lg" className="rounded-lg">
            Volver a Reparto
          </ButtonLink>
        }
      />
    );
  }
  return (
    <OpenShiftForm
      distributorId={distributorId}
      driverUid={driverUid}
      vehicles={usable}
      helpers={helpers.data.filter((helper) => helper.active)}
      products={onSale}
      onOpened={onOpened}
    />
  );
}
