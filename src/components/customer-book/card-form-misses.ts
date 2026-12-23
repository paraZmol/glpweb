import { type CustomerCardForm, prepareCustomerCard } from '@/domain/customers/customer-book';
import { InvalidInputError } from '@/domain/tenancy/errors';
import { fieldMessagesOf } from '@/features/tenancy/tenancy-messages';

/** The key of the box of a new card among the misses (its message lives with the box). */
const CONSENT = 'consent';

/**
 * Everything missing in one attempt to save a card, by field, or null when it can be saved: the
 * fields and the box are told together, not one per tap.
 */
export function cardFormMissesOf(
  form: CustomerCardForm,
  isConsentMissing: boolean,
): Record<string, string> | null {
  const prepared = prepareCustomerCard(form);
  if (prepared.ok && !isConsentMissing) return null;
  const misses = prepared.ok ? {} : fieldMessagesOf(new InvalidInputError(prepared.issues));
  return isConsentMissing ? { ...misses, [CONSENT]: CONSENT } : misses;
}
