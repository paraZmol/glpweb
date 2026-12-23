import { type ReactNode, useEffect, useRef, useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone } from '@/components/common/skeleton';
import type { GeoPoint } from '@/domain/geo/distance';
import { loadMapProvider, type PinMapHandle } from '@/lib/map/map-provider';
import { cn } from '@/lib/utils';

/** Where an empty map opens: the whole country, so nobody's home is the starting point. */
const COUNTRY_CENTER: GeoPoint = { lat: -9.19, lng: -75.0152 };
const COUNTRY_ZOOM = 5;
const POINT_ZOOM = 17;

export const MAP_FAILED_TEXT =
  'No pudimos cargar el mapa. Puedes marcar el punto con tu ubicación, la búsqueda o las coordenadas.';
export const TILES_FAILED_TEXT =
  'El mapa no está mostrando las calles (revisa tu conexión). El pin igual se guarda donde lo pongas.';

type PinMapProps = {
  point: GeoPoint | null;
  onPick: (point: GeoPoint) => void;
  /** What answers the tap (the mark, the button that uses it): right under the map, before the notice. */
  belowMap?: ReactNode;
  className?: string;
};

/**
 * The map where the person taps or drags the pin (PLAN 4.1). The library is a separate download
 * that starts when this appears; if it never arrives the rest of the picker keeps working.
 */
export function PinMap({ point, onPick, belowMap, className }: PinMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<PinMapHandle | null>(null);
  const startPoint = useRef(point);
  const picked = useRef<GeoPoint | null>(point);
  const onPickRef = useRef(onPick);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let isCurrent = true;
    const container = containerRef.current;
    loadMapProvider().then(
      (provider) => {
        if (!isCurrent || !container) return;
        handleRef.current = provider.mountPinMap({
          container,
          center: startPoint.current ?? COUNTRY_CENTER,
          zoom: startPoint.current ? POINT_ZOOM : COUNTRY_ZOOM,
          pin: startPoint.current,
          pinLabel: 'Punto de entrega',
          onPick: (next) => {
            picked.current = next;
            onPickRef.current(next);
          },
          onTilesFailed: () => setTilesFailed(true),
        });
        setStatus('ready');
      },
      () => isCurrent && setStatus('failed'),
    );
    return () => {
      isCurrent = false;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  // A point that did not come from the map (GPS, search, coordinates) moves the pin there.
  useEffect(() => {
    if (status !== 'ready' || point === picked.current) return;
    picked.current = point;
    handleRef.current?.setPin(point);
  }, [point, status]);

  if (status === 'failed') {
    return (
      <div className={cn('flex flex-col gap-2', className)}>
        <InlineAlert tone="info">{MAP_FAILED_TEXT}</InlineAlert>
        {belowMap}
      </div>
    );
  }
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="relative">
        <div
          ref={containerRef}
          role="group"
          aria-label="Mapa para marcar el punto de entrega"
          className="isolate h-60 w-full sm:h-72 overflow-hidden rounded-lg bg-muted lg:h-96"
        />
        {status === 'loading' && <Bone className="absolute inset-0 rounded-lg" />}
      </div>
      {belowMap}
      <p className="text-xs text-muted-foreground">
        Mapa de OpenStreetMap: tu navegador le pide las imágenes de la zona que ves, y le llegan tu
        dirección IP y esa zona. Hornilla no le envía el punto guardado.
      </p>
      {tilesFailed && <InlineAlert tone="info">{TILES_FAILED_TEXT}</InlineAlert>}
    </div>
  );
}
