import { LoaderCircle, LocateFixed } from 'lucide-react';
import { type ReactNode, useCallback } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { ManualLocation } from '@/components/finder/manual-location';
import { formatCoordinates, parseCoordinates } from '@/domain/geo/coordinates';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';
import { type AddressMatch, type AddressSearch, addressSearch } from '@/lib/map/address-search';
import { useDelayedFlag } from '@/lib/use-delayed-flag';
import { AddressSearchBox } from './address-search-box';
import { PinMap } from './pin-map';
import { useLocate } from './use-locate';

// Said BEFORE the browser asks for the permission (tracking-pwa §1).
const WHY =
  'Tu ubicación se usa solo para poner el pin; no se guarda en tu cuenta salvo que guardes la dirección. El mapa se acercará a tu zona y OpenStreetMap recibirá las imágenes de esa zona.';
const NO_PIN = 'Todavía no marcaste el punto: toca el mapa, busca la dirección o usa tu ubicación.';
const NO_PIN_FOR_OTHERS = 'Todavía no marcaste el punto: busca la dirección o toca el mapa.';

type PinPickerProps = {
  point: GeoPoint | null;
  /** The person placed or moved the pin; `label` is the address text a search result carried. */
  onChange: (point: GeoPoint, label?: string) => void;
  /** Message of the form when no pin was placed. */
  error?: string;
  search?: AddressSearch;
  /**
   * Offers "Usar mi ubicación". Off for whoever places the pin of somebody else's address, as the
   * central does for a call: its own position says nothing about where the caller lives.
   */
  canLocate?: boolean;
  /** The address already typed in the form: the search starts with it. */
  typedAddress?: string;
  /** What the screen does with the pin, right under it and before the typed coordinates. */
  children?: ReactNode;
};

/**
 * Where the pin goes (PLAN 4.1): search an address, use the position of the device, tap or drag
 * on the map, or type the coordinates. Every way ends in `onChange`, and none is required: the
 * map is an extra, so a denied permission, a failed search or a map that never loads still
 * leave a way to give the point.
 */
export function PinPicker({
  point,
  onChange,
  error,
  search = addressSearch,
  canLocate = true,
  typedAddress,
  children,
}: PinPickerProps) {
  const { state, locate } = useLocate(onChange);
  const isLocating = state.status === 'locating';
  const showsSearching = useDelayedFlag(isLocating);
  const choose = useCallback(
    (match: AddressMatch) => onChange(match.point, match.label),
    [onChange],
  );
  const typed = (text: string) => {
    const found = parseCoordinates(text);
    if (found) onChange(found);
    return found !== null;
  };

  return (
    <div className="flex flex-col gap-4">
      <AddressSearchBox
        search={search}
        onChoose={choose}
        {...(typedAddress ? { suggestion: typedAddress } : {})}
      />
      {canLocate && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{WHY}</p>
          {state.status === 'failed' && <InlineAlert tone="info">{state.message}</InlineAlert>}
          <Button
            variant="line"
            className="self-start"
            aria-busy={isLocating || undefined}
            onClick={isLocating ? undefined : locate}
          >
            {showsSearching ? (
              <LoaderCircle
                aria-hidden="true"
                strokeWidth={ICON_STROKE}
                className="motion-safe:animate-spin"
              />
            ) : (
              <LocateFixed aria-hidden="true" strokeWidth={ICON_STROKE} />
            )}
            {showsSearching ? 'Buscando…' : 'Usar mi ubicación'}
          </Button>
        </div>
      )}
      <PinMap point={point} onPick={onChange} />
      <p aria-live="polite" className="text-sm tabular-nums">
        {point ? (
          <>
            Punto marcado en el mapa. Arrástralo o toca otro lugar para moverlo.
            <span className="block text-xs text-muted-foreground">
              Coordenadas: {formatCoordinates(point)}
            </span>
          </>
        ) : (
          <span className={error ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
            {error ?? (canLocate ? NO_PIN : NO_PIN_FOR_OTHERS)}
          </span>
        )}
      </p>
      {children}
      <ManualLocation onSubmit={typed} startsOpen={false} />
    </div>
  );
}
