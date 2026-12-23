import { type CustomerCard, expiredSinceOf } from '@/domain/customers/customer-book';
import type { ReloadableResource } from '@/lib/use-async-resource';

/** The one card of a whole phone, as a list of none or one. */
export function asList(
  found: ReloadableResource<CustomerCard | null>,
): ReloadableResource<CustomerCard[]> {
  if (found.status !== 'ready') return found;
  return { ...found, data: found.data ? [found.data] : [] };
}

/** Only the cards a year without orders, when the filter "Vencidas" is on. */
export function onlyExpiredOf(
  page: ReloadableResource<CustomerCard[]>,
  now: Date,
): ReloadableResource<CustomerCard[]> {
  if (page.status !== 'ready') return page;
  return { ...page, data: page.data.filter((card) => expiredSinceOf(card, now) !== null) };
}
