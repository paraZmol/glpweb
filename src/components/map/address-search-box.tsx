import { MapPin, Search } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextField } from '@/components/common/text-field';
import { ICON_STROKE } from '@/lib/icons';
import {
  type AddressMatch,
  type AddressSearch,
  AddressSearchError,
  type AddressSearchFailure,
  MAX_QUERY_LENGTH,
  MIN_QUERY_LENGTH,
} from '@/lib/map/address-search';
import { useOnlineStatus } from '@/lib/use-online-status';

const FAILURE_TEXT: Record<AddressSearchFailure, string> = {
  offline:
    'Sin conexión: la búsqueda necesita internet. Puedes usar tu ubicación o marcar el mapa.',
  timeout: 'La búsqueda tardó demasiado. Vuelve a intentar, o marca el punto en el mapa.',
  unavailable: 'El buscador no responde ahora. Vuelve a intentar, o marca el punto en el mapa.',
};

type State =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; matches: AddressMatch[] }
  | { status: 'failed'; reason: AddressSearchFailure };

type AddressSearchBoxProps = {
  search: AddressSearch;
  onChoose: (match: AddressMatch) => void;
  /** An address already typed in the form: it fills the box until the person writes in it. */
  suggestion?: string;
};

/**
 * Search of an address (PLAN 4.1). It runs when the person taps "Buscar", never while typing:
 * the usage policy of the geocoder forbids search-as-you-type. The text says where it travels.
 */
export function AddressSearchBox({ search, onChoose, suggestion = '' }: AddressSearchBoxProps) {
  const isOnline = useOnlineStatus();
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? suggestion.slice(0, MAX_QUERY_LENGTH);
  const [state, setState] = useState<State>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length < MIN_QUERY_LENGTH || state.status === 'searching') return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ status: 'searching' });
    search.search(text, current.signal).then(
      (matches) => !current.signal.aborted && setState({ status: 'found', matches }),
      (error: unknown) => {
        if (current.signal.aborted) return;
        const reason = error instanceof AddressSearchError ? error.reason : 'unavailable';
        setState({ status: 'failed', reason });
      },
    );
  };

  return (
    <form noValidate role="search" onSubmit={submit} className="flex flex-col gap-3">
      <TextField
        label="Buscar una dirección"
        name="addressSearch"
        autoComplete="off"
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Av. Ejemplo 123, distrito"
        value={text}
        onChange={(event) => setTyped(event.target.value)}
        hint="Lo que escribas se envía a OpenStreetMap (Nominatim), con tu dirección IP, para encontrar el lugar. No enviamos tu nombre ni tu cuenta. Evita escribir datos que no sean la dirección."
      />
      <Button
        type="submit"
        variant="ink"
        className="self-start"
        loading={state.status === 'searching'}
        loadingLabel="Buscando…"
        disabled={!isOnline || text.trim().length < MIN_QUERY_LENGTH}
      >
        <Search aria-hidden="true" strokeWidth={ICON_STROKE} />
        Buscar
      </Button>
      {!isOnline && <InlineAlert tone="info">{FAILURE_TEXT.offline}</InlineAlert>}
      {state.status === 'failed' && isOnline && (
        <InlineAlert tone="error">{FAILURE_TEXT[state.reason]}</InlineAlert>
      )}
      {state.status === 'found' && state.matches.length === 0 && (
        <InlineAlert tone="info">
          No encontramos esa dirección. Prueba con menos datos, o marca el punto en el mapa.
        </InlineAlert>
      )}
      {state.status === 'found' && state.matches.length > 0 && (
        <ul aria-label="Resultados de la búsqueda" className="flex flex-col gap-2">
          {state.matches.map((match) => (
            <li key={`${match.point.lat},${match.point.lng}`}>
              <Button
                type="button"
                variant="line"
                className="h-auto w-full justify-start py-2.5 text-left font-medium whitespace-normal"
                onClick={() => onChoose(match)}
              >
                <MapPin aria-hidden="true" strokeWidth={ICON_STROKE} className="shrink-0" />
                <span>{match.label}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
