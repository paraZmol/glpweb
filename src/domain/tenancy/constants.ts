// Limits shared by the forms, the repositories and firebase/firestore.rules.
// The rules cannot import this file: when a value changes here, change it there too. The rules
// tests in firebase/tests read these constants, so a mismatch fails the build.

export const TRIAL_DAYS = 30;
/** From how many days left a trial is said to end soon (PLAN 9.1a, 9.3a). Not in the rules. */
export const TRIAL_ENDING_DAYS = 7;
export const MAX_DISTRIBUTORS_PER_ACCOUNT = 3;

export const DISTRIBUTOR_NAME_MIN_LENGTH = 2;
export const DISTRIBUTOR_NAME_MAX_LENGTH = 60;
export const ADDRESS_LINE_MAX_LENGTH = 160;

/** Business verification data (PLAN 2.11), kept in `private/settings`. */
export const LEGAL_NAME_MIN_LENGTH = 2;
export const LEGAL_NAME_MAX_LENGTH = 120;
export const HYDROCARBONS_REGISTRY_MIN_LENGTH = 4;
export const HYDROCARBONS_REGISTRY_MAX_LENGTH = 40;
/** Note a platform admin leaves when it sends a listing back to its owner. */
export const REVIEW_NOTE_MAX_LENGTH = 300;

export const DEFAULT_COVERAGE_RADIUS_KM = 5;
export const MIN_COVERAGE_RADIUS_KM = 1;
export const MAX_COVERAGE_RADIUS_KM = 50;

export const DEFAULT_MAX_CYLINDERS_PER_ORDER = 3;
export const MIN_CYLINDERS_PER_ORDER = 1;
export const MAX_CYLINDERS_PER_ORDER_LIMIT = 20;

export const MAX_BRANDS = 8;
export const BRAND_NAME_MAX_LENGTH = 30;
/** Sanity cap against typos when editing a price: S/ 999.00. */
export const MAX_PRICE_CENTS = 99_900;
/**
 * Weight of gas in a cylinder, in whole kilograms (3, 5, 10, 15, 45 kg in Peru): the products of
 * the catalogue and the weight of the "Recarga desde" the public profile repeats.
 */
export const MIN_WEIGHT_KG = 1;
export const MAX_WEIGHT_KG = 100;

export const DEFAULT_BRAND_COLOR = '#d9480f';
export const DEFAULT_CURRENCY = 'PEN';
export const DEFAULT_TIMEZONE = 'America/Lima';

export const DISPLAY_NAME_MAX_LENGTH = 80;

export const MAX_ADDRESSES_PER_USER = 10;
export const ADDRESS_LABEL_MAX_LENGTH = 40;
export const ADDRESS_REFERENCE_MAX_LENGTH = 160;

/** Upper bound of the public search query; the rules reject a larger `limit`. */
export const DISTRIBUTOR_SEARCH_LIMIT = 50;
/** Upper bound of the platform's list of listings waiting for review; the rules enforce it. */
export const PENDING_LISTINGS_LIMIT = 50;
/** Rows per page of the platform's list of distributors (the query asks for one more). */
export const PLATFORM_LIST_PAGE_SIZE = 20;
export const MEMBERSHIPS_QUERY_LIMIT = 20;
export const MEMBERS_QUERY_LIMIT = 100;

const SUNDAY = 0;
const SATURDAY = 6;
export const WEEK_DAYS = [SUNDAY, 1, 2, 3, 4, 5, SATURDAY] as const;
export const DEFAULT_SCHEDULE = {
  days: [...WEEK_DAYS],
  opensAt: '07:00',
  closesAt: '20:00',
} as const;

/** The link to the virtual complaints book of a distributor (https only). */
export const COMPLAINTS_BOOK_URL_MAX_LENGTH = 300;
