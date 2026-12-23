import { PERUVIAN_MOBILE_DIGITS } from '@/domain/tenancy/contact';

const NON_DIGITS = /\D/g;
const PERU_PREFIX = '51';

/**
 * The digits of what was typed or pasted in the search of the customer book: «+51 900 000 081»
 * becomes «900000081». At most the nine digits of a Peruvian mobile.
 */
export function searchDigitsOf(text: string): string {
  const digits = text.replace(NON_DIGITS, '');
  const local =
    digits.length > PERUVIAN_MOBILE_DIGITS && digits.startsWith(PERU_PREFIX)
      ? digits.slice(PERU_PREFIX.length)
      : digits;
  return local.slice(0, PERUVIAN_MOBILE_DIGITS);
}
