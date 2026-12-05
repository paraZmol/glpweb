import { resolveDistributorLink, type DistributorLink } from '../../data/distributors-repo';
import { isValidSlug, normalizeSlug } from '../../domain/tenancy/slug';
import type { PublicDistributor } from '../../domain/tenancy/types';
import { unlistedDistributor } from '../../domain/tenancy/unlisted';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';

/**
 * What `/…?d={slug}` leads to for a customer looking at their own orders: the id even when the
 * profile is no longer public. `data` is null only when no distributor has that link. Same two
 * reads as `useDistributorBySlug`.
 */
export function useDistributorLink(slug: string): ReloadableResource<DistributorLink | null> {
  const normalized = normalizeSlug(slug);
  return useAsyncResource(normalized, () =>
    isValidSlug(normalized) ? resolveDistributorLink(normalized) : Promise.resolve(null),
  );
}

/** The distributor to show: the real one, or the generic stand-in when it is unlisted. */
export function distributorOfLink(
  link: DistributorLink | null,
  slug: string,
): { distributor: PublicDistributor; isListed: boolean } | null {
  if (!link) return null;
  if (link.distributor) return { distributor: link.distributor, isListed: true };
  return { distributor: unlistedDistributor(link.id, normalizeSlug(slug)), isListed: false };
}
