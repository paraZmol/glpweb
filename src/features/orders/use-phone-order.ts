import { useCallback, useRef, useState } from 'react';
import type { Product } from '../../domain/catalog/product';
import type { GeoPoint } from '../../domain/geo/distance';
import { PricesChangedError } from '../../domain/orders/errors';
import type { Promotion } from '../../domain/pricing/promotion';
import { isPinMovedFrom } from '../../domain/customers/customer-book';
import { isOutsideCoverage } from '../../domain/orders/creation';
import { useAsyncAction } from '../../lib/use-async-action';
import { reserveOrderId, takePhoneOrder } from './order-actions';
import { isCardSeen } from './phone-order-book';
import { describeOrderError } from './order-messages';
import {
  EMPTY_PHONE_ORDER,
  type PhoneOrderErrors,
  type PhoneOrderForm,
  isPhoneOrderStarted,
  phoneOrderPricing,
  preparePhoneOrder,
} from './phone-order-form';

export interface PhoneOrderInput {
  distributorId: string;
  authorUid: string;
  plant: GeoPoint;
  coverageRadiusKm: number;
  products: readonly Product[];
  /** The promotions of the distributor: the ones in force apply on their own (D14, PLAN 4.2). */
  promotions: readonly Promotion[];
  /**
   * `isCardGone`: the card found at the lookup was deleted meanwhile and was not saved again
   * (legal §3b): the screen says so.
   */
  onPlaced: (orderId: string, isCardGone: boolean) => void;
  /** The total changed inside the transaction: read the promotions again. */
  onPricesChanged?: () => void;
}

/**
 * What was typed in the form of an order taken by phone and what is wrong with it. It lives in
 * the page, not in the panel: opening another order or going back does not lose it until the
 * person says "Descartar" (user 2026-12-05).
 */
export function usePhoneDraft() {
  const [form, setForm] = useState<PhoneOrderForm>(EMPTY_PHONE_ORDER);
  const [errors, setErrors] = useState<PhoneOrderErrors>({});
  // The id of the call being taken: kept across retries so a lost answer cannot make two orders.
  const reservedId = useRef<string | null>(null);

  const change = useCallback((patch: Partial<PhoneOrderForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const cleared = { ...current };
      for (const key of Object.keys(patch)) {
        delete cleared[key as keyof PhoneOrderErrors];
      }
      return cleared;
    });
  }, []);
  const reset = useCallback(() => {
    setForm(EMPTY_PHONE_ORDER);
    setErrors({});
    reservedId.current = null;
  }, []);

  return {
    form,
    errors,
    setErrors,
    change,
    reset,
    reservedId,
    isStarted: isPhoneOrderStarted(form),
  };
}

export type PhoneDraft = ReturnType<typeof usePhoneDraft>;

/**
 * The send of the form of an order taken by phone (PLAN 4.4). Once an order exists it never
 * starts another: a double tap on "Registrar" cannot take the same call twice.
 */
export function usePhoneOrder(input: PhoneOrderInput, draft: PhoneDraft) {
  const { plant, coverageRadiusKm, products, promotions } = input;
  const pricing = phoneOrderPricing(draft.form.cart, products, promotions);
  const { form, errors, change, setErrors } = draft;
  const [problem, setProblem] = useState<string | null>(null);
  const { isRunning, run } = useAsyncAction();
  const hasPlaced = useRef(false);

  const send = () => {
    if (hasPlaced.current) return;
    const checked = preparePhoneOrder(form, products);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok || !pricing) return;
    setProblem(null);
    void run(async () => {
      try {
        draft.reservedId.current ??= reserveOrderId(input.distributorId);
        const placed = await takePhoneOrder({
          orderId: draft.reservedId.current,
          distributorId: input.distributorId,
          authorUid: input.authorUid,
          lines: form.cart,
          promotions,
          shownTotalCents: pricing.totals.totalCents,
          saveToBook: form.saveToBook,
          cardSeen: isCardSeen(form),
          pinMoved:
            form.cardPoint !== null &&
            isPinMovedFrom(form.cardPoint, checked.contact.address.point),
          ...checked.contact,
        });
        hasPlaced.current = true;
        input.onPlaced(placed.orderId, placed.isCardGone);
      } catch (error) {
        if (error instanceof PricesChangedError) input.onPricesChanged?.();
        setProblem(describeOrderError(error));
      }
    });
  };

  const isOutside =
    form.point !== null && isOutsideCoverage({ plant, coverageRadiusKm, destination: form.point });
  return {
    form,
    change,
    errors,
    problem,
    isSending: isRunning,
    isOutside,
    pricing,
    totalCents: pricing?.totals.totalCents ?? null,
    send,
  };
}

export type PhoneOrder = ReturnType<typeof usePhoneOrder>;
