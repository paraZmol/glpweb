import { checkBrandColor } from '../brand/brand-color-check';
import { type GeoPoint, isValidGeoPoint } from '../geo/distance';
import { checkComplaintsBookUrl, normalizeComplaintsBookUrl } from './complaints-book';
import {
  ADDRESS_LINE_MAX_LENGTH,
  BRAND_NAME_MAX_LENGTH,
  DEFAULT_BRAND_COLOR,
  DEFAULT_COVERAGE_RADIUS_KM,
  DISPLAY_NAME_MAX_LENGTH,
  DISTRIBUTOR_NAME_MAX_LENGTH,
  DISTRIBUTOR_NAME_MIN_LENGTH,
  MAX_BRANDS,
  MAX_COVERAGE_RADIUS_KM,
  MAX_CYLINDERS_PER_ORDER_LIMIT,
  MAX_PRICE_CENTS,
  MAX_WEIGHT_KG,
  MIN_COVERAGE_RADIUS_KM,
  MIN_CYLINDERS_PER_ORDER,
  MIN_WEIGHT_KG,
  WEEK_DAYS,
} from './constants';
import {
  isValidBrandColor,
  isValidTimeOfDay,
  normalizeBrandColor,
  normalizePeruvianMobile,
} from './contact';
import {
  type Check,
  checkInteger,
  checkPhone,
  checkRange,
  checkText,
  checkVisibleText,
  collectIssues,
  type FieldIssue,
  type Validated,
} from './field-checks';
import { normalizeSlug, validateSlug } from './slug';
import type { PublicDistributor, Schedule } from './types';
import { type BusinessVerificationInput, prepareBusinessVerification } from './verification-input';

/**
 * What the sign-up form collects, the business verification data included (PLAN 2.11).
 * Everything else gets a default the owner can edit later.
 */
export interface NewDistributorInput extends BusinessVerificationInput {
  name: string;
  slug: string;
  contactPhone: string;
  /** Defaults to `contactPhone`. */
  whatsapp?: string;
  addressLine: string;
  plant: GeoPoint;
  coverageRadiusKm?: number;
  brandColor?: string;
  ownerName: string;
  ownerPhone: string;
}

export type NewDistributor = Required<NewDistributorInput>;

/** Fields an owner may edit on the public profile. The rules hold the same whitelist. */
export const EDITABLE_PROFILE_FIELDS = [
  'name',
  'contactPhone',
  'whatsapp',
  'addressLine',
  'plant',
  'coverageRadiusKm',
  'brandColor',
  'schedule',
  'maxCylindersPerOrder',
  'brands',
  'priceFromCents',
  'priceFromWeightKg',
  'complaintsBookUrl',
  'yapePlinPhone',
] as const satisfies readonly (keyof PublicDistributor)[];

export type DistributorProfilePatch = Partial<
  Pick<PublicDistributor, (typeof EDITABLE_PROFILE_FIELDS)[number]>
>;

/**
 * A business name carries at least one letter or digit and no control or invisible format
 * character: punctuation, emoji or invisible characters alone are not a name.
 * firebase/firestore.rules repeats the check (isBusinessName).
 */
function checkName(name: string): Check {
  return checkVisibleText(name, DISTRIBUTOR_NAME_MIN_LENGTH, DISTRIBUTOR_NAME_MAX_LENGTH);
}

function checkSchedule(schedule: Schedule): Check {
  const days = schedule.days;
  const knownDays = days.every((day) => (WEEK_DAYS as readonly number[]).includes(day));
  if (days.length === 0 || days.length > WEEK_DAYS.length || !knownDays) return 'invalid';
  if (new Set(days).size !== days.length) return 'invalid';
  return isValidTimeOfDay(schedule.opensAt) && isValidTimeOfDay(schedule.closesAt)
    ? null
    : 'invalid';
}

function checkBrands(brands: string[]): Check {
  if (brands.length > MAX_BRANDS) return 'tooLong';
  const valid = brands.every((brand) => checkVisibleText(brand, 1, BRAND_NAME_MAX_LENGTH) === null);
  return valid ? null : 'invalid';
}

const checkPrice = (priceCents: number | null): Check =>
  priceCents === null ? null : checkInteger(priceCents, 1, MAX_PRICE_CENTS);

const PROFILE_CHECKS: {
  [K in keyof DistributorProfilePatch]-?: (
    value: NonNullable<PublicDistributor[K]> | null,
  ) => Check;
} = {
  name: (v) => checkName(v ?? ''),
  contactPhone: (v) => checkPhone(v ?? ''),
  whatsapp: (v) => checkPhone(v ?? ''),
  addressLine: (v) => checkText(v ?? '', 0, ADDRESS_LINE_MAX_LENGTH),
  plant: (v) => (v !== null && isValidGeoPoint(v) ? null : 'invalid'),
  coverageRadiusKm: (v) =>
    checkRange(v ?? Number.NaN, MIN_COVERAGE_RADIUS_KM, MAX_COVERAGE_RADIUS_KM),
  brandColor: (v) => (isValidBrandColor(v ?? '') ? null : 'invalid'),
  schedule: (v) => (v === null ? 'invalid' : checkSchedule(v)),
  maxCylindersPerOrder: (v) =>
    checkInteger(v ?? Number.NaN, MIN_CYLINDERS_PER_ORDER, MAX_CYLINDERS_PER_ORDER_LIMIT),
  brands: (v) => (v === null ? 'invalid' : checkBrands(v)),
  priceFromCents: (v) => checkPrice(v),
  priceFromWeightKg: (v) => (v === null ? null : checkInteger(v, MIN_WEIGHT_KG, MAX_WEIGHT_KG)),
  complaintsBookUrl: (v) => checkComplaintsBookUrl(v),
  yapePlinPhone: (v) => (v === null ? null : checkPhone(v)),
};

function normalizePatch(patch: DistributorProfilePatch): DistributorProfilePatch {
  const normalized: DistributorProfilePatch = { ...patch };
  if (patch.name !== undefined) normalized.name = patch.name.trim();
  if (patch.addressLine !== undefined) normalized.addressLine = patch.addressLine.trim();
  if (patch.contactPhone !== undefined) {
    normalized.contactPhone = normalizePeruvianMobile(patch.contactPhone);
  }
  if (patch.whatsapp !== undefined) normalized.whatsapp = normalizePeruvianMobile(patch.whatsapp);
  if (patch.brandColor !== undefined) normalized.brandColor = normalizeBrandColor(patch.brandColor);
  if (patch.brands !== undefined) normalized.brands = patch.brands.map((brand) => brand.trim());
  if (typeof patch.complaintsBookUrl === 'string') {
    normalized.complaintsBookUrl = normalizeComplaintsBookUrl(patch.complaintsBookUrl);
  }
  if (typeof patch.yapePlinPhone === 'string') {
    // An emptied field removes the number.
    const phone = normalizePeruvianMobile(patch.yapePlinPhone);
    normalized.yapePlinPhone = phone === '' ? null : phone;
  }
  return normalized;
}

/**
 * A brand colour must also be visible: one that the page background swallows is refused with
 * the closest tone that passes (decision of 2026-10-10, PLAN 2.9). The security rules cannot
 * compute contrast, so this check exists only here; it protects looks, not data.
 */
function brandColorIssue(color: string): FieldIssue | null {
  const check = checkBrandColor(color);
  if (check.ok || check.reason === 'invalid') return null;
  return { field: 'brandColor', code: 'tooFaint', suggestion: check.suggestion };
}

/** One rejected field of a profile edit, or null when the value is fine. */
function profileIssue(field: keyof DistributorProfilePatch, value: unknown): FieldIssue | null {
  const code = (PROFILE_CHECKS[field] as (v: unknown) => Check)(value);
  if (code) return { field, code };
  return field === 'brandColor' ? brandColorIssue(value as string) : null;
}

/** Normalises and validates an edit of the public profile. Unknown fields are dropped. */
export function prepareProfilePatch(
  patch: DistributorProfilePatch,
): Validated<DistributorProfilePatch> {
  const normalized = normalizePatch(patch);
  const value: Record<string, unknown> = {};
  const issues: FieldIssue[] = [];
  for (const field of EDITABLE_PROFILE_FIELDS) {
    const fieldValue = normalized[field];
    if (fieldValue === undefined) continue;
    const issue = profileIssue(field, fieldValue);
    if (issue) issues.push(issue);
    value[field] = fieldValue;
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, value };
}

/** Normalises and validates the sign-up form, filling the optional fields with defaults. */
export function prepareNewDistributor(input: NewDistributorInput): Validated<NewDistributor> {
  const contactPhone = normalizePeruvianMobile(input.contactPhone);
  const verification = prepareBusinessVerification(input);
  const value: NewDistributor = {
    ...(verification.ok ? verification.value : input),
    name: input.name.trim(),
    slug: normalizeSlug(input.slug),
    contactPhone,
    whatsapp: input.whatsapp ? normalizePeruvianMobile(input.whatsapp) : contactPhone,
    addressLine: input.addressLine.trim(),
    plant: input.plant,
    coverageRadiusKm: input.coverageRadiusKm ?? DEFAULT_COVERAGE_RADIUS_KM,
    brandColor: normalizeBrandColor(input.brandColor ?? DEFAULT_BRAND_COLOR),
    ownerName: input.ownerName.trim(),
    ownerPhone: normalizePeruvianMobile(input.ownerPhone),
  };
  const profile = prepareProfilePatch({
    name: value.name,
    contactPhone: value.contactPhone,
    // Without its own number WhatsApp mirrors the contact phone: report that problem once.
    ...(input.whatsapp ? { whatsapp: value.whatsapp } : {}),
    addressLine: value.addressLine,
    plant: value.plant,
    coverageRadiusKm: value.coverageRadiusKm,
    brandColor: value.brandColor,
  });
  const issues: FieldIssue[] = profile.ok ? [] : [...profile.issues];
  if (!verification.ok) issues.push(...verification.issues);
  issues.push(
    ...collectIssues([
      ['slug', validateSlug(value.slug)],
      // The founder's name is also the name of its member, which the staff reads (PLAN 3.2).
      ['ownerName', checkVisibleText(value.ownerName, 1, DISPLAY_NAME_MAX_LENGTH)],
      ['ownerPhone', checkPhone(value.ownerPhone)],
    ]),
  );
  return issues.length > 0 ? { ok: false, issues } : { ok: true, value };
}
