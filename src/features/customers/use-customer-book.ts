import type { CustomerCard } from '../../domain/customers/customer-book';
import { customerIdOf } from '../../domain/customers/customer-book';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';
import { findCustomerCard, listCustomerCards } from './book-actions';

// The book of customers (PLAN 4.9). Not live: read when the screen opens and each time the
// person comes back to it; call `reload()` after saving or deleting. Pass null while the
// distributor is not known.

/** A page of the book for the office, latest saved first (up to 50). */
export function useCustomerCards(d: string | null): ReloadableResource<CustomerCard[]> {
  const key = d ? `customerCards:${d}` : null;
  const cards = useAsyncResource(key, () => listCustomerCards(d ?? ''));
  useRefreshOnReturn(cards.reload, key !== null);
  return cards;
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
