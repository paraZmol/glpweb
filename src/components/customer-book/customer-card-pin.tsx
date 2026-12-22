import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import { BOOK_COPY } from '@/features/customers/book-messages';

type CustomerCardPinProps = {
  point: GeoPoint | null;
  /** The address typed on the card: the search starts with it. */
  typedAddress: string;
  canWrite: boolean;
  error?: string | undefined;
  onChange: (point: GeoPoint) => void;
};

/**
 * The point of the door on a card: the search or the map, never "Usar mi ubicación" (the office
 * is not at that door). Read-only, it only says whether there is one. Where the search text goes
 * is said once, by the hint of the search field (docs/legal/avisos-pedidos.md §3b).
 */
export function CustomerCardPin({
  point,
  typedAddress,
  canWrite,
  error,
  onChange,
}: CustomerCardPinProps) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-heading text-lg font-bold">Punto de la puerta (opcional)</h3>
      {canWrite ? (
        <PinPicker
          point={point}
          onChange={(next) => onChange(next)}
          canLocate={false}
          typedAddress={typedAddress}
          {...(error ? { error } : {})}
        />
      ) : (
        <p className="text-sm font-semibold">
          {point ? BOOK_COPY.withPoint : BOOK_COPY.withoutPoint}
        </p>
      )}
    </div>
  );
}
