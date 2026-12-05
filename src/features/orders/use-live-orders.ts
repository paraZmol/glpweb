import { useEffect, useMemo, useRef, useState } from 'react';
import { listOrderContacts, watchAliveOrders } from '../../data/orders-repo';
import type { OrderContact } from '../../domain/orders/contact';
import type { Order } from '../../domain/orders/order';
import type { ReloadableResource } from '../../lib/use-async-resource';
import { useLiveResource } from '../../lib/use-live-resource';
import { usePageVisible } from '../../lib/use-page-visible';

// The live board of the central (PLAN 4.4, 4.5; user 2026-12-05). Free-quota rules: ONE listener
// on the filtered, limited query of the orders in progress, open only while the tab is visible
// (closed when it hides and when the screen leaves); contacts are never listened to, each one is
// read once by id when its order first appears.

/**
 * The orders in progress, kept up to date while the tab is visible. Cost: up to 50 reads (+1 by
 * the rules) each time it starts (opening, coming back to the tab: a return within 30 minutes
 * is billed only for what changed), then one read per order that enters, changes or leaves.
 * `reload()` listens again from scratch (the "Actualizar" button, the retry of an error).
 */
export function useLiveAliveOrders(d: string | null): ReloadableResource<Order[]> {
  const isVisible = usePageVisible();
  return useLiveResource(d && isVisible ? `liveAliveOrders:${d}` : null, (emit, fail) =>
    watchAliveOrders(d ?? '', emit, fail),
  );
}

interface Known {
  distributorId: string;
  contacts: ReadonlyMap<string, OrderContact>;
}

/**
 * The contacts of the orders on the screen, by order id. Each contact is read once, when its
 * order first appears (an order that was already there is not read again, whatever else
 * changed). Pass the ids of the orders loaded, or null before they are. The owner and the
 * dispatcher only. Cost: one read per NEW order plus 1 by the rules per query of 30.
 */
export function useIncrementalContacts(
  d: string | null,
  orderIds: readonly string[] | null,
): {
  contacts: ReadonlyMap<string, OrderContact> | undefined;
  hasFailed: boolean;
  retry: () => void;
} {
  const [known, setKnown] = useState<Known | null>(null);
  const [hasFailed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const asked = useRef<{ distributorId: string | null; ids: Set<string> }>({
    distributorId: null,
    ids: new Set(),
  });
  const key = d && orderIds ? [...orderIds].sort().join(',') : null;

  useEffect(() => {
    if (!d || key === null) return undefined;
    if (asked.current.distributorId !== d) asked.current = { distributorId: d, ids: new Set() };
    const missing = key.split(',').filter((id) => id !== '' && !asked.current.ids.has(id));
    if (missing.length === 0) return undefined;
    missing.forEach((id) => asked.current.ids.add(id));
    // A late answer is still kept (the contact does not change); only another distributor's is not.
    listOrderContacts(d, missing).then(
      (found) => {
        if (asked.current.distributorId !== d) return;
        setFailed(false);
        setKnown((current) => {
          const merged = new Map(current?.distributorId === d ? current.contacts : []);
          for (const contact of found) merged.set(contact.orderId, contact);
          return { distributorId: d, contacts: merged };
        });
      },
      () => {
        // Asked again with the next change of the list (or the "Actualizar" of the screen).
        missing.forEach((id) => asked.current.ids.delete(id));
        setFailed(true);
      },
    );
    return undefined;
    // `attempt` only asks again after a failure.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [d, key, attempt]);

  const contacts = useMemo(
    () => (known && known.distributorId === d ? known.contacts : undefined),
    [known, d],
  );
  return { contacts, hasFailed, retry: () => setAttempt((current) => current + 1) };
}
