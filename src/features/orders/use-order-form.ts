import { useRef, useState } from 'react';
import type { Product } from '../../domain/catalog/product';
import type { Promotion } from '../../domain/pricing/promotion';
import { isOutsideCoverage, promisedMinutesFor } from '../../domain/orders/creation';
import { cylinderCount } from '../../domain/orders/lines';
import type { Address, PublicDistributor, UserProfile } from '../../domain/tenancy/types';
import { useAsyncAction } from '../../lib/use-async-action';
import type { ProfileErrors } from '../auth/auth-forms';
import { owesTerms } from '../auth/terms-elsewhere';
import { type Cart, priceCart } from './order-cart';
import { prepareContact } from './order-contact-form';
import { describeOrderRefusal, isAliveOrderRefusal, isNotSentRefusal } from './order-refusal';
import { type Offer, placeCheckedOrder } from './place-order';

/** Stands for the address just added, which the list does not hold yet when it is saved. */
const NEWEST = '@newest';

export interface OrderFormInput {
  distributor: PublicDistributor;
  products: readonly Product[];
  /** The live promotions the page read (PLAN 4.2): they price the cart on screen. */
  promotions: readonly Promotion[];
  cart: Cart;
  uid: string;
  profile: UserProfile | null;
  addresses: readonly Address[];
  /** The catalogue or a promotion changed under the person: show what is on sale now. */
  onOfferChanged: (offer: Offer) => void;
  onPlaced: (orderId: string) => void;
  /** Refused because a new edition of the terms or the privacy policy is not accepted yet. */
  onTermsOwed: () => void;
}

/** Why the order did not go out, for the screen to say it. */
export type OrderProblem =
  | { kind: 'changed' }
  | { kind: 'alive'; text: string }
  /** `canCall`: the rules refused it, so the screen offers the distributor's phone. */
  | { kind: 'failed'; text: string; canCall: boolean };

/**
 * The state of the order form of a signed-in customer (PLAN 4.2): which address, who receives,
 * what is blocking the order and the one send. The send is a single action at a time and, once
 * an order exists, never starts another: a double tap cannot create two orders.
 */
export function useOrderForm(input: OrderFormInput) {
  const { distributor, products, promotions, cart, uid, profile, addresses } = input;
  const [addressId, setAddressId] = useState<string | null>(null);
  const [contact, setContact] = useState({
    name: profile?.displayName ?? '',
    phone: profile?.phone ?? '',
  });
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [problem, setProblem] = useState<OrderProblem | null>(null);
  const { isRunning, run } = useAsyncAction();
  const hasPlaced = useRef(false);
  const [isPlaced, setPlaced] = useState(false);

  const chosen =
    addressId === NEWEST ? addresses.at(-1) : addresses.find((a) => a.id === addressId);
  const selected = chosen ?? addresses[0] ?? null;
  const { plant, coverageRadiusKm, maxCylindersPerOrder: maxCylinders } = distributor;
  const reaches = (address: Address) =>
    isOutsideCoverage({ plant, coverageRadiusKm, destination: address.location });
  const pricing = priceCart(cart, products, maxCylinders, promotions);
  const totalCents = pricing?.totals.totalCents ?? null;
  const isOverLimit = cylinderCount(cart) > maxCylinders;
  const isOutside = selected !== null && reaches(selected);
  const minutes = selected && !isOutside ? promisedMinutesFor(plant, selected.location) : null;

  const send = () => {
    if (hasPlaced.current || !selected || totalCents === null || isOutside) return;
    const checked = prepareContact(contact, selected);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) return;
    setProblem(null);
    void run(async () => {
      try {
        const outcome = await placeCheckedOrder({
          distributorId: distributor.id,
          customerUid: uid,
          maxCylinders,
          lines: cart,
          contact: checked.contact,
          shownTotalCents: totalCents,
        });
        if (outcome.kind === 'changed') {
          input.onOfferChanged({ products: outcome.products, promotions: outcome.promotions });
          setProblem({ kind: 'changed' });
          return;
        }
        hasPlaced.current = true;
        setPlaced(true);
        input.onPlaced(outcome.orderId);
      } catch (error) {
        if (isNotSentRefusal(error) && (await owesTerms(uid))) {
          input.onTermsOwed();
          return;
        }
        const text = describeOrderRefusal(error, { name: distributor.name, maxCylinders });
        setProblem(
          isAliveOrderRefusal(error)
            ? { kind: 'alive', text }
            : { kind: 'failed', text, canCall: isNotSentRefusal(error) },
        );
      }
    });
  };

  return {
    selected,
    setAddressId,
    selectNewest: () => setAddressId(NEWEST),
    contact,
    setContact,
    errors,
    problem,
    isSending: isRunning || isPlaced,
    isOutside,
    isOverLimit,
    isOutsideAddress: reaches,
    pricing,
    totalCents,
    minutes,
    send,
  };
}

export type OrderForm = ReturnType<typeof useOrderForm>;
