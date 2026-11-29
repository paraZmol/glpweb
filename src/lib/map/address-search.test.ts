import { describe, expect, it, vi } from 'vitest';
import {
  AddressSearchError,
  createNominatimSearch,
  MIN_GAP_MS,
  normalizeQuery,
} from './address-search';

const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const PARK = { lat: '-12.0464', lon: '-77.0428', display_name: 'Parque Uno, Lima, Perú' };

function setup(respond: (init?: RequestInit) => Promise<Response>) {
  const fetch = vi.fn((_url: unknown, init?: RequestInit) => respond(init));
  let clock = 1_000_000;
  const waits: number[] = [];
  const search = createNominatimSearch({
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => clock,
    wait: (ms) => {
      waits.push(ms);
      clock += ms;
      return Promise.resolve();
    },
  });
  return { fetch, search, waits, tick: (ms: number) => (clock += ms) };
}

// PLAN 4.1 and the Nominatim usage policy: one request per second, no autocomplete, cache,
// only the typed text on the wire.
describe('address search', () => {
  it('turns the answer into places and sends nothing but the text and fixed options', async () => {
    const { fetch, search } = setup(() =>
      answer([PARK, { lat: 'x', lon: '1', display_name: 'Roto' }]),
    );

    const matches = await search.search('  Av. Ñandú  12 & más  ');

    expect(matches).toEqual([
      { label: 'Parque Uno, Lima, Perú', point: { lat: -12.0464, lng: -77.0428 } },
    ]);
    const url = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Av. Ñandú 12 & más',
      format: 'jsonv2',
      limit: '5',
      countrycodes: 'pe',
      'accept-language': 'es',
    });
  });

  it('does not ask for fewer than three letters', async () => {
    const { fetch, search } = setup(() => answer([]));

    expect(await search.search('  ab ')).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers a repeated search from memory', async () => {
    const { fetch, search } = setup(() => answer([PARK]));

    await search.search('Parque Uno');
    await search.search('  parque   UNO ');

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps one second between two requests', async () => {
    const { search, waits, tick } = setup(() => answer([]));

    await search.search('primera calle');
    tick(300);
    await search.search('segunda calle');

    expect(waits).toHaveLength(1);
    expect(waits[0]).toBe(MIN_GAP_MS - 300);
  });

  it.each([
    ['a server error', () => answer({}, 503)],
    ['an answer that is not a list', () => answer({ error: 'x' })],
  ])('reports %s as unavailable', async (_name, respond) => {
    const { search } = setup(respond);

    await expect(search.search('calle larga')).rejects.toMatchObject({ reason: 'unavailable' });
  });

  it('reports a network failure as offline when the browser says so', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const { search } = setup(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(search.search('calle larga')).rejects.toBeInstanceOf(AddressSearchError);
    await expect(search.search('calle corta')).rejects.toMatchObject({ reason: 'offline' });
    vi.unstubAllGlobals();
  });

  it('gives up with a timeout when the service does not answer', async () => {
    vi.useFakeTimers();
    try {
      const { search } = setup(
        (init) =>
          new Promise<Response>((_done, fail) =>
            init?.signal?.addEventListener('abort', () =>
              fail(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
      const failure = expect(search.search('calle lenta')).rejects.toMatchObject({
        reason: 'timeout',
      });
      await vi.advanceTimersByTimeAsync(8_001);
      await failure;
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the caller cancel without reporting a failure of the service', async () => {
    const { search } = setup(
      (init) =>
        new Promise<Response>((_done, fail) =>
          init?.signal?.addEventListener('abort', () =>
            fail(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );
    const controller = new AbortController();
    const pending = search.search('calle larga', controller.signal);
    await Promise.resolve();
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('normalizeQuery', () => {
  it('trims, collapses spaces and caps the length', () => {
    expect(normalizeQuery('  a   b\n c ')).toBe('a b c');
    expect(normalizeQuery('x'.repeat(500))).toHaveLength(120);
  });
});
