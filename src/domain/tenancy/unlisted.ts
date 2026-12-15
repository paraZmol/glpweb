import type { GeoPoint } from '../geo/distance';
import {
  DEFAULT_BRAND_COLOR,
  DEFAULT_COVERAGE_RADIUS_KM,
  DEFAULT_CURRENCY,
  DEFAULT_MAX_CYLINDERS_PER_ORDER,
  DEFAULT_SCHEDULE,
} from './constants';
import type { PublicDistributor } from './types';

/** How a sentence calls a distributor whose profile the person may no longer read. */
export const UNLISTED_NAME = 'la distribuidora';

const NOWHERE: GeoPoint = { lat: 0, lng: 0 };

/**
 * Stand-in for a distributor that stopped being listed (suspended, trial over, approval
 * withdrawn) while a customer still has an order with it. The customer keeps the right to read,
 * cancel and rate that order, but the profile (name, phones, colour) is no longer public, so
 * nothing of it is invented: no phone, no brand colour, a generic name. Only the id and the
 * slug are real, and both came from the public slug link.
 */
export function unlistedDistributor(id: string, slug: string): PublicDistributor {
  const epoch = new Date(0);
  return {
    id,
    name: UNLISTED_NAME,
    slug,
    contactPhone: '',
    whatsapp: '',
    addressLine: '',
    plant: NOWHERE,
    coverageRadiusKm: DEFAULT_COVERAGE_RADIUS_KM,
    brandColor: DEFAULT_BRAND_COLOR,
    acceptingOrders: false,
    schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] },
    maxCylindersPerOrder: DEFAULT_MAX_CYLINDERS_PER_ORDER,
    brands: [],
    priceFromCents: null,
    priceFromWeightKg: null,
    complaintsBookUrl: null,
    yapePlinPhone: null,
    currency: DEFAULT_CURRENCY,
    createdAt: epoch,
    updatedAt: epoch,
  };
}
