import { Bone, LoadingRegion } from '@/components/common/skeleton';

/** The shape of the settlement while it loads (its code and its data). */
export function SettlementSkeleton() {
  return (
    <LoadingRegion
      label="Cargando la liquidación"
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]"
    >
      <Bone className="h-96 rounded-lg" />
      <Bone className="h-80 rounded-lg" />
    </LoadingRegion>
  );
}
