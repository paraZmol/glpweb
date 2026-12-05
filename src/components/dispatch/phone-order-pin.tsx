import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';

type PhoneOrderPinProps = {
  point: GeoPoint | null;
  isOutside: boolean;
  onPlace: (point: GeoPoint, label?: string) => void;
};

/** The pin of a phone order is optional: the map opens on request and says what no pin means. */
export function PhoneOrderPin({ point, isOutside, onPlace }: PhoneOrderPinProps) {
  const [isOpen, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="line"
        className="self-start"
        aria-expanded={isOpen}
        onClick={() => setOpen((current) => !current)}
      >
        <MapPin aria-hidden="true" strokeWidth={ICON_STROKE} />
        {isOpen ? 'Ocultar el mapa' : 'Marcar el pin (opcional)'}
      </Button>
      {!isOpen && !point && (
        <p className="text-sm text-muted-foreground">
          Sin pin, el pedido queda en la planta: quien reparte se guía por la dirección y la
          referencia.
        </p>
      )}
      {isOpen && <PinPicker point={point} onChange={onPlace} canLocate={false} />}
      {isOutside && (
        <InlineAlert tone="info">
          Esta dirección queda fuera de tu zona de reparto. El pedido se registra y dice «Fuera de
          tu zona».
        </InlineAlert>
      )}
    </div>
  );
}
