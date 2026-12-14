import { MapPin } from 'lucide-react';
import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';
import { PhoneOrderOutside } from './phone-order-notices';

type PhoneOrderPinProps = {
  point: GeoPoint | null;
  isOutside: boolean;
  /** What the form has as the address: the search starts with it, so it is typed once. */
  typedAddress: string;
  /** Message of the form when the order was sent without a pin. */
  error?: string | undefined;
  onPlace: (point: GeoPoint, label?: string) => void;
};

/**
 * The pin of a phone order is required: quien reparte sigue el punto del mapa, no la dirección
 * escrita, y sin él iría a la planta. Search the address or tap the map.
 */
export function PhoneOrderPin({
  point,
  isOutside,
  typedAddress,
  error,
  onPlace,
}: PhoneOrderPinProps) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold">
        <MapPin aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        Punto de entrega
      </h3>
      <p className="text-sm text-muted-foreground">
        Quien reparte sigue este punto, no la dirección escrita. Sin él iría a la planta.
      </p>
      <PinPicker
        point={point}
        onChange={onPlace}
        canLocate={false}
        typedAddress={typedAddress}
        {...(error ? { error } : {})}
      />
      {isOutside && <PhoneOrderOutside />}
    </div>
  );
}
