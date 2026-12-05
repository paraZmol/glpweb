import { MapPin } from 'lucide-react';
import { InlineAlert } from '@/components/common/inline-alert';
import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';

type PhoneOrderPinProps = {
  point: GeoPoint | null;
  isOutside: boolean;
  /** Message of the form when the order was sent without a pin. */
  error?: string | undefined;
  onPlace: (point: GeoPoint, label?: string) => void;
};

/**
 * The pin of a phone order is required: quien reparte sigue el punto del mapa, no la dirección
 * escrita, y sin él iría a la planta. Search the address or tap the map.
 */
export function PhoneOrderPin({ point, isOutside, error, onPlace }: PhoneOrderPinProps) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold">
        <MapPin aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        Punto de entrega
      </h3>
      <p className="text-sm text-muted-foreground">
        Quien reparte sigue este punto en el mapa, no la dirección escrita. Búscala aquí o toca el
        mapa: sin el punto iría a la planta.
      </p>
      <PinPicker point={point} onChange={onPlace} canLocate={false} {...(error ? { error } : {})} />
      {isOutside && (
        <InlineAlert tone="info">
          Esta dirección queda fuera de tu zona de reparto. El pedido se registra y dice «Fuera de
          tu zona».
        </InlineAlert>
      )}
    </div>
  );
}
