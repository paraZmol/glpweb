import {
  deleteCustomerCard,
  getCustomerCard,
  listCustomerCards,
  saveCustomerCard,
  saveDoorPoint,
} from '../../data/customers-repo';
import {
  canKeepCustomerBook,
  type CustomerCard,
  type CustomerCardForm,
  pointChangeOf,
  prepareCustomerCard,
} from '../../domain/customers/customer-book';
import {
  doorPointRefusal,
  type DoorPointAttempt,
  DoorPointError,
} from '../../domain/customers/door-point';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import type { OfficeActor } from './block-actions';

// The distributor's book of customers (PLAN 4.9, user 2026-12-21). The office keeps it; the
// driver saves the point at a door. Every refusal here is checked again by the rules.

export { getCustomerCard as findCustomerCard, listCustomerCards };

/**
 * Saves the card the office typed. Creating a card records that `actor` confirmed the person's
 * yes to the book: the screen asks before calling (docs/legal/avisos-pedidos.md §3b). Throws `InvalidInputError` (the fields, see
 * `prepareCustomerCard`) or `PermissionDeniedError` (a driver) before writing anything, then
 * `CardGoneError` (`opened` was deleted meanwhile: nothing is written), `PermissionDeniedError`
 * (read-only, refused by the rules) or `OfflineError`. Returns the id of the card (the
 * normalized phone).
 */
export async function saveCard(
  distributorId: string,
  actor: OfficeActor,
  form: CustomerCardForm,
  opened: CustomerCard | null = null,
): Promise<string> {
  if (!canKeepCustomerBook(actor.role)) throw new PermissionDeniedError();
  const prepared = prepareCustomerCard(form);
  if (!prepared.ok) throw new InvalidInputError(prepared.issues);
  // The pin as it was when the card was opened: unmoved, the stored point is not written over.
  const keepsPoint = opened !== null && pointChangeOf(opened, form.point) === 'keep';
  await saveCustomerCard({
    distributorId,
    authorUid: actor.uid,
    card: prepared.value,
    keepsPoint,
    isEdit: opened !== null,
  });
  return prepared.value.phone;
}

/** Deletes a card. Same errors as `saveCard` once past the role. */
export async function removeCard(
  distributorId: string,
  actor: OfficeActor,
  card: Pick<CustomerCard, 'id'>,
): Promise<void> {
  if (!canKeepCustomerBook(actor.role)) throw new PermissionDeniedError();
  await deleteCustomerCard(distributorId, card.id);
}

/**
 * "Estoy en la puerta: guardar este punto": the driver at the door of the phone order it carries
 * moves the point of the card of that phone, which must exist, to one reading of the GPS. The
 * screen offers the button only when `doorPointRefusal` is null or `tooSoon` (wait). Throws `DoorPointError` (the domain's reason)
 * before writing anything, then `PermissionDeniedError` or `OfflineError`.
 */
export async function saveDoorPointAt(
  distributorId: string,
  attempt: DoorPointAttempt,
): Promise<void> {
  const refusal = doorPointRefusal(attempt);
  if (refusal) throw new DoorPointError(refusal);
  await saveDoorPoint({
    distributorId,
    driverUid: attempt.driverUid,
    phone: attempt.phone,
    point: attempt.point,
  });
}
