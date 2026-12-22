import { type GeoPoint, isValidGeoPoint } from '@/domain/geo/distance';
import { MAX_QUERY_LENGTH, MIN_QUERY_LENGTH } from './address-query';

export { MAX_QUERY_LENGTH, MIN_QUERY_LENGTH };

/** One place the geocoder found for what was typed. */
export interface AddressMatch {
  label: string;
  point: GeoPoint;
}

export type AddressSearchFailure = 'offline' | 'timeout' | 'unavailable';

export class AddressSearchError extends Error {
  constructor(readonly reason: AddressSearchFailure) {
    super(`Address search failed: ${reason}`);
    this.name = 'AddressSearchError';
  }
}

/** Geocoder behind an interface: screens never know which service answers. */
export interface AddressSearch {
  /** Rejects with `AddressSearchError`. Resolves with no matches when nothing was found. */
  search: (text: string, signal?: AbortSignal) => Promise<AddressMatch[]>;
}

// Nominatim usage policy: at most one request per second, no search-as-you-type (so a search is
// always a tap on "Buscar"), results cached, and the app identified (the browser sends its own
// origin as Referer; nothing but the typed text is in the URL).
const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
export const MIN_GAP_MS = 1100;
const TIMEOUT_MS = 8000;
const MAX_RESULTS = 5;
const CACHE_SIZE = 30;
const LABEL_MAX = 160;
const SEARCH_COUNTRY = 'pe';

/** Trimmed, single spaces, capped: the same place typed twice is one request. */
export function normalizeQuery(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH);
}

function parseMatches(body: unknown): AddressMatch[] {
  if (!Array.isArray(body)) throw new AddressSearchError('unavailable');
  const matches: AddressMatch[] = [];
  for (const item of body as Record<string, unknown>[]) {
    const point = { lat: Number(item?.lat), lng: Number(item?.lon) };
    const label = typeof item?.display_name === 'string' ? item.display_name.trim() : '';
    if (label && isValidGeoPoint(point)) matches.push({ label: label.slice(0, LABEL_MAX), point });
  }
  return matches.slice(0, MAX_RESULTS);
}

type Deps = {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
};

export function createNominatimSearch(deps: Deps = {}): AddressSearch {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = deps.now ?? Date.now;
  const cache = new Map<string, AddressMatch[]>();
  let lastRequestAt = Number.NEGATIVE_INFINITY;

  return {
    async search(text, signal) {
      const query = normalizeQuery(text);
      if (query.length < MIN_QUERY_LENGTH) return [];
      const key = query.toLowerCase();
      const cached = cache.get(key);
      if (cached) return cached;
      const gap = lastRequestAt + MIN_GAP_MS - now();
      if (gap > 0) await wait(gap);
      lastRequestAt = now();

      // One signal for both ways out: the caller gave up, or the service took too long.
      // (AbortSignal.any is left out: Safari before 17.4 does not have it.)
      const timeout = new AbortController();
      const giveUp = () => timeout.abort();
      signal?.addEventListener('abort', giveUp);
      const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
      const url = new URL(ENDPOINT);
      url.search = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        limit: String(MAX_RESULTS),
        countrycodes: SEARCH_COUNTRY,
        'accept-language': 'es',
      }).toString();
      try {
        const response = await doFetch(url, {
          signal: timeout.signal,
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new AddressSearchError('unavailable');
        const matches = parseMatches(await response.json());
        if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value as string);
        cache.set(key, matches);
        return matches;
      } catch (error) {
        if (error instanceof AddressSearchError || signal?.aborted) throw error;
        if (timeout.signal.aborted) throw new AddressSearchError('timeout');
        throw new AddressSearchError(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'unavailable',
        );
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', giveUp);
      }
    },
  };
}

/** The geocoder of the app. */
export const addressSearch: AddressSearch = createNominatimSearch();
