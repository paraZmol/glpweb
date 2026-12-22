import { Check, LocateFixed, Map as MapIcon, MapPin, RotateCw } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { LookupState } from '@/features/location/use-address-lookup';
import { ICON_STROKE } from '@/lib/icons';
import type { AddressMatch, AddressSearchFailure } from '@/lib/map/address-search';
import { useOnlineStatus } from '@/lib/use-online-status';

const FAILURE_TEXT: Record<AddressSearchFailure, string> = {
  offline: 'Sin conexión: la búsqueda necesita internet.',
  timeout: 'La búsqueda tardó demasiado.',
  unavailable: 'El buscador de direcciones no responde ahora.',
};
const NOTHING_FOUND =
  'No encontramos esa dirección. Prueba solo con la calle y el distrito, por ejemplo: Av. Los Pinos 245, Comas.';

type AddressResultsProps = {
  state: LookupState;
  /** The state when the card opened: an answer already there then is not a new one. */
  openedWith: LookupState;
  /** The address in use, marked in the list. */
  chosenLabel?: string;
  onChoose: (match: AddressMatch) => void;
  onRetry: () => void;
  onLocate: () => void;
  onOpenMap: () => void;
};

const ICON = { 'aria-hidden': true, strokeWidth: ICON_STROKE } as const;

/**
 * What the address search answered (PLAN 4.8): the places found, to pick one with a tap, or
 * what to do when nothing was found or the search failed. Never a dead end.
 */
export function AddressResults({
  state,
  openedWith,
  chosenLabel,
  ...actions
}: AddressResultsProps) {
  const isOnline = useOnlineStatus();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answered = useRef(openedWith);
  const count = state.status === 'found' ? state.matches.length : 0;
  // A new answer is announced where the eyes go next: on the count of places found. An old one
  // shown again (the card reopened) leaves the focus on the field.
  useEffect(() => {
    if (answered.current === state) return;
    answered.current = state;
    if (state.status === 'found' && state.matches.length > 0) headingRef.current?.focus();
  }, [state]);

  if (state.status === 'failed' && isOnline) {
    return (
      <InlineAlert tone="error">
        <p>{FAILURE_TEXT[state.reason]} Vuelve a intentar, o usa tu ubicación.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="line" onClick={actions.onRetry}>
            <RotateCw {...ICON} />
            Reintentar
          </Button>
          <Button variant="line" onClick={actions.onLocate}>
            <LocateFixed {...ICON} />
            Usar mi ubicación
          </Button>
        </div>
      </InlineAlert>
    );
  }
  if (state.status !== 'found') return null;
  if (count === 0) {
    return (
      <InlineAlert tone="info">
        <p>{NOTHING_FOUND}</p>
        <Button variant="line" className="mt-3" onClick={actions.onOpenMap}>
          <MapIcon {...ICON} />
          Marcar en el mapa
        </Button>
      </InlineAlert>
    );
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-sm font-semibold text-muted-foreground"
      >
        {count === 1 ? '1 resultado: tócalo para elegirlo' : `${count} resultados: toca el tuyo`}
      </h2>
      <ul className="flex flex-col gap-2">
        {state.matches.map((match) => {
          const isChosen = match.label === chosenLabel;
          return (
            <li key={`${match.point.lat},${match.point.lng}`}>
              <Button
                variant={isChosen ? 'soft' : 'line'}
                aria-current={isChosen || undefined}
                className="h-auto min-h-12 w-full justify-start py-2.5 text-left font-medium whitespace-normal"
                onClick={() => actions.onChoose(match)}
              >
                {isChosen ? (
                  <Check {...ICON} className="shrink-0" />
                ) : (
                  <MapPin {...ICON} className="shrink-0" />
                )}
                <span>{match.label}</span>
                {isChosen && <span className="sr-only">(elegida)</span>}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
