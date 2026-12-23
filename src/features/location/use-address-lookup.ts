import { useCallback, useEffect, useRef, useState } from 'react';
import type { AddressMatch, AddressSearchFailure } from '../../lib/map/address-search';

export type LookupState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; matches: AddressMatch[] }
  | { status: 'failed'; reason: AddressSearchFailure };

export interface AddressLookup {
  state: LookupState;
  /** What is typed in the box: it survives closing and opening "Cambiar". */
  query: string;
  setQuery: (text: string) => void;
  /** Looks the text up. Only from a tap on "Buscar": the geocoder forbids search-as-you-type. */
  search: (text: string) => void;
}

/** The geocoder is a download of its own: the home does not carry it in its first load. */
async function lookUp(text: string, signal: AbortSignal): Promise<AddressMatch[]> {
  const { addressSearch } = await import('../../lib/map/address-search');
  return addressSearch.search(text, signal);
}

function failureOf(error: unknown): AddressSearchFailure {
  const reason = (error as { reason?: unknown } | null)?.reason;
  if (reason === 'offline' || reason === 'timeout') return reason;
  // The geocoder's own code did not arrive: without a connection, that is what it means.
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unavailable';
}

/**
 * The address search of "Entregar en" (PLAN 4.8): what was typed goes to the geocoder, and the
 * answer stays here while the person picks one. A newer search cancels the one on its way.
 */
export function useAddressLookup(): AddressLookup {
  const [state, setState] = useState<LookupState>({ status: 'idle' });
  const [query, setQuery] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const search = useCallback((text: string) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ status: 'searching' });
    lookUp(text, current.signal).then(
      (matches) => !current.signal.aborted && setState({ status: 'found', matches }),
      (error: unknown) => {
        if (!current.signal.aborted) setState({ status: 'failed', reason: failureOf(error) });
      },
    );
  }, []);

  return { state, query, setQuery, search };
}
