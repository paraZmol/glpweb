import { useCallback } from 'react';
import type { CustomerCard } from '../../domain/customers/customer-book';
import { customerIdOf } from '../../domain/customers/customer-book';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import {
  COSTLY_RETURN_REFRESH_GAP_MS,
  isReturnTooSoon,
  useRefreshOnReturn,
} from '../../lib/use-refresh-on-return';
import { findCustomerCard, listCustomerCards } from './book-actions';

// The book of customers (PLAN 4.9). Not live: read when the screen opens and when the person comes
// back to it; call `reload()` after saving or deleting. Pass null while the distributor is not
// known.

/** The last page read of each book, and when: up to 50 reads, kept for a minute (PLAN §11). */
const pages = new Map<string, { readAt: number; cards: CustomerCard[] }>();

const freshPageOf = (key: string): CustomerCard[] | null => {
  const kept = pages.get(key);
  const isFresh = kept && isReturnTooSoon(Date.now(), kept.readAt, COSTLY_RETURN_REFRESH_GAP_MS);
  return isFresh ? kept.cards : null;
};

async function readPage(key: string, d: string): Promise<CustomerCard[]> {
  const fresh = freshPageOf(key);
  if (fresh) return fresh;
  const cards = await listCustomerCards(d);
  pages.set(key, { readAt: Date.now(), cards });
  return cards;
}

/**
 * A page of the book for the office, latest saved first (up to 50). It costs up to 50 reads, so
 * the page read less than a minute ago is used again: on a return to the window and when the tab
 * "Libreta" opens again. A change elsewhere (the point a driver saved at a door) shows within a
 * minute; the person's own change at once (`reload()` reads it again).
 */
export function useCustomerCards(d: string | null): ReloadableResource<CustomerCard[]> {
  const key = d ? `customerCards:${d}` : null;
  const cards = useAsyncResource(key, () => readPage(key ?? '', d ?? ''));
  const { reload } = cards;
  const readAgain = useCallback(() => {
    if (key) pages.delete(key);
    reload();
  }, [key, reload]);
  const refreshIfOld = useCallback(() => {
    if (key && freshPageOf(key) === null) readAgain();
  }, [key, readAgain]);
  useRefreshOnReturn(refreshIfOld, key !== null, COSTLY_RETURN_REFRESH_GAP_MS);
  return { ...cards, reload: readAgain };
}

/**
 * The card of the phone being typed, or null: read only once the text is a whole mobile, so
 * typing does not cost a read per key. For the phone order (fill in the form) and for the driver
 * (the phone of the order it carries: "Cómo llegar al punto guardado"). Cost: 1 read, plus 1 by
 * the rules for the office and 5 for a driver.
 */
export function useCustomerCard(
  d: string | null,
  rawPhone: string,
): ReloadableResource<CustomerCard | null> {
  const phone = customerIdOf(rawPhone);
  const key = d && phone ? `customerCard:${d}:${phone}` : null;
  const card = useAsyncResource(key, () => findCustomerCard(d ?? '', phone ?? ''));
  // Like the list: someone may have edited, deleted or pinned it while the person was away.
  useRefreshOnReturn(card.reload, key !== null);
  return card;
}
