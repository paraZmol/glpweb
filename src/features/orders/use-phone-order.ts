import { useRef, useState } from 'react';
import type { Product } from '../../domain/catalog/product';
import type { GeoPoint } from '../../domain/geo/distance';
import { isOutsideCoverage } from '../../domain/orders/creation';
import { useAsyncAction } from '../../lib/use-async-action';
import { takePhoneOrder } from './order-actions';
import { describeOrderError } from './order-messages';
import {
  EMPTY_PHONE_ORDER,
  type PhoneOrderErrors,
  type PhoneOrderForm,
  phoneOrderTotal,
  preparePhoneOrder,
} from './phone-order-form';

export interface PhoneOrderInput {
  distributorId: string;
  authorUid: string;
  plant: GeoPoint;
  coverageRadiusKm: number;
  products: readonly Product[];
  onPlaced: (orderId: string) => void;
}

/**
 * The state of the form of an order taken by phone (PLAN 4.4): what was typed, what is wrong
 * with it and the one send. Once an order exists it never starts another: a double tap on
 * "Registrar" cannot take the same call twice.
 */
export function usePhoneOrder(input: PhoneOrderInput) {
  const { plant, coverageRadiusKm, products } = input;
  const [form, setForm] = useState<PhoneOrderForm>(EMPTY_PHONE_ORDER);
  const [errors, setErrors] = useState<PhoneOrderErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const { isRunning, run } = useAsyncAction();
  const hasPlaced = useRef(false);

  const change = (patch: Partial<PhoneOrderForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const cleared = { ...current };
      for (const key of Object.keys(patch)) {
        delete cleared[key as keyof PhoneOrderErrors];
      }
      return cleared;
    });
  };

  const send = () => {
    if (hasPlaced.current) return;
    const checked = preparePhoneOrder(form, plant, products);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) return;
    setProblem(null);
    void run(async () => {
      try {
        const orderId = await takePhoneOrder({
          distributorId: input.distributorId,
          authorUid: input.authorUid,
          lines: form.cart,
          ...checked.contact,
        });
        hasPlaced.current = true;
        input.onPlaced(orderId);
      } catch (error) {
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
    totalCents: phoneOrderTotal(form.cart, products),
    send,
  };
}

export type PhoneOrder = ReturnType<typeof usePhoneOrder>;
