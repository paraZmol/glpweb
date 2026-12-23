import type { Page } from '@playwright/test';

/**
 * Counts the documents Firestore sends to a page, which is what the free quota bills (one read
 * per document that arrives, also on a listener's first answer and on each later change).
 *
 * The web SDK talks to the emulator through streaming requests; a script added before the app
 * loads reads a copy of every answer on `/Listen/channel` and counts its `documentChange`
 * messages. It counts what arrives, not what the SDK serves from its local cache (that costs
 * nothing), so it is the number the quota sees. Call it BEFORE the first `goto`.
 *
 * It also follows the queries themselves: a query is open from the moment the SDK sends it
 * (`addTarget` in the body of a request to the same channel), before the server acknowledges it
 * (`ADD`), until the server says it has sent all its documents (`CURRENT`) or, for a one-time read
 * (`getDocs`), that it is done with it (`REMOVE`), or the SDK withdraws it (`removeTarget`). That
 * is how a test knows a load has finished without waiting a fixed time, also one that has just
 * left and is still on its way to the server.
 *
 * A copy of a document that one query already received, unchanged (same `updateTime`), is not
 * counted again. Firestore sends a query only what changed, but the emulator starts a query over
 * (`RESET`) and sends all its documents again when other documents of the same collection are
 * written, anywhere: with other tests writing at the same time, a one-time read the slow page
 * had not closed yet got the same member document five times (CI, 2026-12-16). An answer it
 * cannot read makes `total()` fail instead of counting less.
 */
export async function countFirestoreReads(page: Page): Promise<FirestoreReads> {
  await page.addInitScript(() => {
    const counter = {
      documents: 0,
      requests: 0,
      finished: 0,
      open: new Set<number>(),
      names: [] as string[],
      /** One line per counted copy: when it arrived, under which query, last written when. */
      arrivals: [] as string[],
      unreadable: 0,
      /** `target|name|updateTime` of every copy counted. */
      seen: new Set<string>(),
    };
    (window as unknown as { hornillaReads: typeof counter }).hornillaReads = counter;
    interface ListenMessage {
      documentChange?: { document?: { name?: string; updateTime?: string }; targetIds?: number[] };
      targetChange?: { targetChangeType?: string; targetIds?: number[] };
    }
    const onDocument = ({
      document,
      targetIds = [],
    }: NonNullable<ListenMessage['documentChange']>) => {
      const copies = targetIds.map((id) => `${id}|${document?.name}|${document?.updateTime}`);
      if (copies.length > 0 && copies.every((copy) => counter.seen.has(copy))) return;
      for (const copy of copies) counter.seen.add(copy);
      counter.documents += 1;
      // The path inside the database, which says what was read when a budget fails.
      const path = document?.name?.replace(/^.*?\/documents\//, '') ?? '?';
      counter.names.push(path);
      counter.arrivals.push(
        `${path} (at ${Math.round(performance.now())} ms, query ${targetIds.join('+')}, written ${document?.updateTime})`,
      );
    };
    const onTarget = ({
      targetChangeType: type,
      targetIds = [],
    }: NonNullable<ListenMessage['targetChange']>) => {
      for (const id of targetIds) {
        if (type === 'ADD') counter.open.add(id);
        if (type === 'CURRENT' || type === 'REMOVE') counter.open.delete(id);
        if (type === 'REMOVE') counter.finished += 1;
      }
    };
    // An answer is a run of frames, each its length in characters, a line break and a JSON array
    // of `[number, [message]]`; one frame may arrive split between two chunks.
    const readFrames = (text: string): string => {
      let rest = text;
      for (;;) {
        const lineEnd = rest.indexOf('\n');
        const size = Number(rest.slice(0, lineEnd));
        if (lineEnd < 0 || rest.length < lineEnd + 1 + size) return rest;
        const frame: unknown = JSON.parse(rest.slice(lineEnd + 1, lineEnd + 1 + size));
        rest = rest.slice(lineEnd + 1 + size);
        for (const entry of Array.isArray(frame) ? frame : []) {
          const message = (Array.isArray(entry) && Array.isArray(entry[1]) && entry[1][0]) as
            ListenMessage | undefined;
          if (message?.documentChange) onDocument(message.documentChange);
          if (message?.targetChange) onTarget(message.targetChange);
        }
      }
    };
    // What the SDK sends on the channel: form fields `reqN___data__`, each one JSON message.
    const onSent = (body: string) => {
      for (const [key, value] of new URLSearchParams(body)) {
        if (!/^req\d+___data__$/.test(key)) continue;
        try {
          const message = JSON.parse(value) as {
            addTarget?: { targetId?: number };
            removeTarget?: number;
          };
          if (typeof message.addTarget?.targetId === 'number') {
            counter.open.add(message.addTarget.targetId);
          }
          if (typeof message.removeTarget === 'number') counter.open.delete(message.removeTarget);
        } catch {
          counter.unreadable += 1;
        }
      }
    };
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof Request ? input.url : `${input}`;
      // The SDK hands over a ready `Request`; its body is read from a copy before it leaves.
      if (url.includes('/Listen/channel') && input instanceof Request && input.method === 'POST') {
        onSent(await input.clone().text());
      }
      const response = await originalFetch(input, init);
      if (url.includes('/Listen/channel') && response.body) {
        counter.requests += 1;
        const reader = response.clone().body?.getReader();
        const decoder = new TextDecoder();
        void (async () => {
          if (!reader) return;
          let text = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            text = readFrames(text + decoder.decode(value, { stream: true }));
          }
        })().catch((error: unknown) => {
          // A request the SDK closes (or a page that leaves) ends its stream: nothing to count.
          if (error instanceof SyntaxError) counter.unreadable += 1;
        });
      }
      return response;
    };
  });
  type Counter = {
    documents: number;
    requests: number;
    finished: number;
    open: Set<number>;
    names: string[];
    arrivals: string[];
    unreadable: number;
  };
  const counterOf = () =>
    page.evaluate(() => {
      const counter = (window as unknown as { hornillaReads?: Counter }).hornillaReads;
      return {
        documents: counter?.documents ?? 0,
        finished: counter?.finished ?? 0,
        unanswered: counter?.open.size ?? 0,
        requests: counter?.requests ?? 0,
        names: counter?.names ?? [],
        arrivals: counter?.arrivals ?? [],
        unreadable: counter?.unreadable ?? 0,
      };
    });
  return {
    total: async () => {
      const { documents, unreadable } = await counterOf();
      if (unreadable > 0) throw new Error(`${unreadable} answers of Firestore could not be read`);
      return documents;
    },
    finishedReads: async () => (await counterOf()).finished,
    unansweredQueries: async () => (await counterOf()).unanswered,
    listenRequests: async () => (await counterOf()).requests,
    documentNames: async () => (await counterOf()).names,
    documentArrivals: async () => (await counterOf()).arrivals,
  };
}

export interface FirestoreReads {
  /** Documents that arrived since the page opened (all navigations of the same page count). */
  total: () => Promise<number>;
  /** One-time reads (`getDocs`, `getDoc`) the server has finished answering. */
  finishedReads: () => Promise<number>;
  /** Queries the SDK sent that the server has not finished answering yet. */
  unansweredQueries: () => Promise<number>;
  /** Streaming requests the SDK opened: more than usual means a stream was cut and reopened. */
  listenRequests: () => Promise<number>;
  /** The path of each document that arrived, in order (a document read twice shows twice). */
  documentNames: () => Promise<string[]>;
  /**
   * The same, in the same order, with when each one arrived, under which query and when it was
   * last written: a new write by somebody else and a re-read of an old document tell apart.
   */
  documentArrivals: () => Promise<string[]>;
}
