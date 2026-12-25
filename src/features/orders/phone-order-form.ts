import type { Product } from '../../domain/catalog/product';
import type { CustomerCard } from '../../domain/customers/customer-book';
import type { Promotion } from '../../domain/pricing/promotion';
import type { GeoPoint } from '../../domain/geo/distance';
import { MAX_PHONE_ORDER_CYLINDERS } from '../../domain/orders/constants';
import type { ContactDetails } from '../../domain/orders/contact';
import { lineRequestsIssue } from '../../domain/orders/lines';
import { prepareAddress, prepareUserProfile } from '../../domain/tenancy/account-input';
import { normalizePeruvianMobile } from '../../domain/tenancy/contact';
import type { FormErrors } from '../auth/auth-forms';
import { PHONE_INFORMED_ERROR } from './phone-order-copy';
import { type Cart, type CartPricing, priceCart } from './order-cart';

// The form of the order the central takes by phone (PLAN 4.4): who calls, where to, what they
// ask for. The pin is optional: without it the order points at the plant, which says nothing
// about where the customer lives, so the address and its reference carry the place.

export interface PhoneOrderForm {
  name: string;
  phone: string;
  addressLine: string;
  reference: string;
  /** Null until the pin is placed. */
  point: GeoPoint | null;
  cart: Cart;
  /** The staff warned the caller that the data is noted. A reminder: it is not saved. */
  informed: boolean;
  /** Also save who called in the book of customers, with the order (PLAN 4.9). */
  saveToBook: boolean;
  /**
   * The pin the card of the book filled in, or null: moving the pin away from it is what replaces
   * the point saved on the card (`isPinMovedFrom`); otherwise the card keeps its point.
   */
  cardPoint: GeoPoint | null;
  /**
   * What "Usar los datos" filled in, as it filled it, or null: changing the mobile empties every
   * field that still says it, since another number is another person (`phoneOrderPatchOfPhone`).
   */
  fromCard: CardFill | null;
  /**
   * The mobiles whose card the lookup found while this call was taken: the person already said
   * yes to the book, so the office did not read the script again (legal §3b). A card among them
   * deleted before "Registrar pedido" is not saved again (`isCardSeen`).
   */
  cardsFound: readonly string[];
}

/** The fields a card of the book fills in. */
export type CardFill = Partial<
  Pick<PhoneOrderForm, 'name' | 'addressLine' | 'reference' | 'point'>
>;

export const EMPTY_PHONE_ORDER: PhoneOrderForm = {
  name: '',
  phone: '',
  addressLine: '',
  reference: '',
  point: null,
  cart: [],
  informed: false,
  saveToBook: false,
  cardPoint: null,
  fromCard: null,
  cardsFound: [],
};

export type PhoneOrderErrors = FormErrors<
  'name' | 'phone' | 'addressLine' | 'reference' | 'point' | 'cart' | 'informed'
>;

const MESSAGES = {
  name: 'Escribe el nombre de quien llama.',
  phone: 'Escribe un celular de 9 dígitos que empiece en 9.',
  addressLine: 'Escribe la dirección: calle, número y distrito.',
  addressLineLong: 'La dirección admite hasta 160 caracteres.',
  reference: 'La referencia admite hasta 160 caracteres.',
  point:
    'Marca dónde se entrega: busca la dirección o toca el mapa. Sin el punto, quien reparte iría a la planta.',
  cart: 'Agrega al menos un producto.',
  cartOver: `Un pedido por teléfono admite hasta ${MAX_PHONE_ORDER_CYLINDERS} balones.`,
  cartLines: 'Un pedido admite hasta 6 productos distintos.',
} as const;

export type PhoneOrderCheck =
  { ok: true; contact: ContactDetails } | { ok: false; errors: PhoneOrderErrors };

function cartMessage(cart: Cart, products: readonly Product[]): string | undefined {
  const issue = lineRequestsIssue(cart, products, MAX_PHONE_ORDER_CYLINDERS);
  if (issue === null) return undefined;
  if (issue === 'empty') return MESSAGES.cart;
  if (issue === 'tooManyCylinders') return MESSAGES.cartOver;
  return issue === 'tooManyLines' ? MESSAGES.cartLines : 'Revisa los productos del pedido.';
}

/** What the repository takes, or the message of every field that is not ready. */
export function preparePhoneOrder(
  form: PhoneOrderForm,
  products: readonly Product[],
): PhoneOrderCheck {
  const profile = prepareUserProfile({ displayName: form.name, phone: form.phone });
  const hasPhone = form.phone.trim() !== '';
  const address = prepareAddress({
    label: 'Teléfono',
    addressLine: form.addressLine,
    reference: form.reference,
    // Checked below: until the pin is placed the address is judged on its text alone.
    location: form.point ?? { lat: 0, lng: 0 },
  });
  const failed = (field: string) =>
    (!profile.ok && profile.issues.some((i) => i.field === field)) ||
    (!address.ok && address.issues.some((i) => i.field === field));
  const errors: PhoneOrderErrors = {};
  if (failed('displayName')) errors.name = MESSAGES.name;
  if (!hasPhone || failed('phone')) errors.phone = MESSAGES.phone;
  if (failed('addressLine')) {
    errors.addressLine =
      form.addressLine.trim() === '' ? MESSAGES.addressLine : MESSAGES.addressLineLong;
  }
  if (failed('reference')) errors.reference = MESSAGES.reference;
  if (form.point === null) errors.point = MESSAGES.point;
  const cart = cartMessage(form.cart, products);
  if (cart) errors.cart = cart;
  if (!form.informed) errors.informed = PHONE_INFORMED_ERROR;
  if (Object.keys(errors).length > 0 || !profile.ok || !address.ok) return { ok: false, errors };
  return {
    ok: true,
    contact: {
      customerName: profile.value.displayName,
      customerPhone: normalizePeruvianMobile(form.phone),
      address: {
        point: address.value.location,
        line: address.value.addressLine,
        reference: address.value.reference === '' ? null : address.value.reference,
      },
    },
  };
}

/**
 * The cart priced as the order would freeze it, the promotions in force applied (PLAN 4.2,
 * marketing D14), or null while it is empty or cannot be sold.
 */
export const phoneOrderPricing = (
  cart: Cart,
  products: readonly Product[],
  promotions: readonly Promotion[] = [],
): CartPricing | null => priceCart(cart, products, MAX_PHONE_ORDER_CYLINDERS, promotions);

/** What the form shows as the total, or null while the cart is empty or cannot be sold. */
export const phoneOrderTotal = (
  cart: Cart,
  products: readonly Product[],
  promotions: readonly Promotion[] = [],
): number | null => phoneOrderPricing(cart, products, promotions)?.totals.totalCents ?? null;

/**
 * What a card of the book fills in when the phone typed has one (PLAN 4.9): name, address,
 * reference and pin, each only when the card has it. The phone is the card's, normalized. The
 * staff still checks it with the caller: nothing is sent until "Registrar".
 */
export function phoneOrderPatchOfCard(card: CustomerCard): { phone: string } & CardFill {
  return {
    phone: card.phone,
    ...(card.name === null ? {} : { name: card.name }),
    ...(card.addressLine === null ? {} : { addressLine: card.addressLine }),
    ...(card.reference === null ? {} : { reference: card.reference }),
    ...(card.point === null ? {} : { point: card.point }),
  };
}

/** Whether the person has typed or marked anything: what "Descartar" would lose. */
export function isPhoneOrderStarted(form: PhoneOrderForm): boolean {
  return (
    [form.name, form.phone, form.addressLine, form.reference].some((text) => text.trim() !== '') ||
    form.point !== null ||
    form.informed ||
    form.cart.length > 0
  );
}
