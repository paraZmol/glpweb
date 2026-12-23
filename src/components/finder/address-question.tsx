import { Search } from 'lucide-react';
import { type FormEvent, type Ref, useId, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextField } from '@/components/common/text-field';
import type { AddressLookup } from '@/features/location/use-address-lookup';
import { ICON_STROKE } from '@/lib/icons';
import { MAX_QUERY_LENGTH, MIN_QUERY_LENGTH } from '@/lib/map/address-query';
import { useOnlineStatus } from '@/lib/use-online-status';

// docs/legal/avisos-pedidos.md §11, "Textos cortos del buscador de la portada": word for word.
const PRIVACY_LINE = 'Buscamos tu dirección en OpenStreetMap. No enviamos tu nombre ni tu cuenta.';
// The full texts of the search and of the map, as the address form says them (PLAN 4.1).
const PRIVACY_DETAIL = [
  'Lo que escribas se envía a OpenStreetMap (Nominatim), con tu dirección IP, para encontrar el lugar. No enviamos tu nombre ni tu cuenta. Evita escribir datos que no sean la dirección.',
  'Si abres el mapa, tu navegador le pide a OpenStreetMap las imágenes de la zona que ves, y le llegan tu dirección IP y esa zona. Hornilla no le envía el punto guardado.',
  'El punto que elijas, y la dirección si la buscaste, quedan solo en este dispositivo, no en tu cuenta, hasta 30 días o hasta que cierres sesión o toques «Olvidar esta ubicación».',
];
const TOO_SHORT = 'Escribe tu calle y tu distrito, por ejemplo: Av. Los Pinos 245, Comas.';
const OFFLINE =
  'Sin conexión: la búsqueda necesita internet. Vuelve a intentar cuando tengas señal.';

type AddressQuestionProps = {
  lookup: AddressLookup;
  isMainAction: boolean;
  fieldRef: Ref<HTMLInputElement>;
};

/**
 * "¿En qué dirección estás?" (PLAN 4.8): the first way of giving the point, for whoever does
 * not use the GPS. It is a plain form; the geocoder downloads when the person taps "Buscar".
 */
export function AddressQuestion({ lookup, isMainAction, fieldRef }: AddressQuestionProps) {
  const { query, setQuery, search, state } = lookup;
  const isOnline = useOnlineStatus();
  const detailId = useId();
  const [error, setError] = useState<string | undefined>();
  const [showsDetail, setShowsDetail] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (state.status === 'searching') return;
    const isLongEnough = query.trim().length >= MIN_QUERY_LENGTH;
    setError(isLongEnough ? undefined : TOO_SHORT);
    if (isLongEnough) search(query);
  };

  return (
    <div className="flex flex-col gap-3">
      <form noValidate role="search" onSubmit={submit} className="flex flex-col gap-3">
        <TextField
          ref={fieldRef}
          label="¿En qué dirección estás?"
          name="deliveryAddress"
          autoComplete="street-address"
          enterKeyHint="search"
          maxLength={MAX_QUERY_LENGTH}
          placeholder="Ej.: Av. Los Pinos 245, Comas"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setError(undefined);
          }}
          error={error}
        />
        {!isOnline && <InlineAlert tone="info">{OFFLINE}</InlineAlert>}
        <Button
          type="submit"
          variant={isMainAction ? 'primary' : 'ink'}
          loading={state.status === 'searching'}
          loadingLabel="Buscando…"
          disabled={!isOnline}
        >
          <Search aria-hidden="true" strokeWidth={ICON_STROKE} />
          Buscar
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">{PRIVACY_LINE}</p>
      <Button
        variant="quiet"
        className="-mt-2 self-start px-2"
        aria-expanded={showsDetail}
        aria-controls={showsDetail ? detailId : undefined}
        onClick={() => setShowsDetail(!showsDetail)}
      >
        Más sobre privacidad
      </Button>
      {showsDetail && (
        <div id={detailId} className="flex flex-col gap-2 text-sm text-muted-foreground">
          {PRIVACY_DETAIL.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}
    </div>
  );
}
