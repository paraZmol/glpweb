import { type FormEvent, useCallback, useEffect, useRef } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { FieldError } from '@/components/common/text-field';
import type { Product } from '@/domain/catalog/product';
import { promisedMinutesFor } from '@/domain/orders/creation';
import { formatMoney } from '@/domain/money/format';
import { type PhoneDraft, usePhoneOrder } from '@/features/orders/use-phone-order';
import { useFocusFirstInvalid } from '@/lib/use-focus-first-invalid';
import { useOnlineStatus } from '@/lib/use-online-status';
import { PhoneOrderFields } from './phone-order-fields';
import { PhoneOrderIntro, PhoneOrderTotalNotice } from './phone-order-notices';
import { PhoneOrderPin } from './phone-order-pin';
import { PhoneOrderProducts } from './phone-order-products';

type PhoneOrderPanelProps = {
  distributor: {
    id: string;
    name: string;
    contactPhone: string;
    plant: { lat: number; lng: number };
    coverageRadiusKm: number;
    currency: string;
  };
  authorUid: string;
  products: readonly Product[];
  /** What was typed: it lives in the page, so it survives opening another order. */
  draft: PhoneDraft;
  /** Asks to throw the order away (the page asks first if something was typed). */
  onDiscard: () => void;
  onPlaced: (orderId: string) => void;
};

const FORM_ID = 'phone-order-form';

/** The order of somebody who calls (PLAN 4.4): quick to fill with the phone at the ear. */
export function PhoneOrderPanel({
  distributor,
  authorUid,
  products,
  draft,
  onDiscard,
  onPlaced,
}: PhoneOrderPanelProps) {
  const isOnline = useOnlineStatus();
  const rootRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // The call is on: the first thing to type is the name.
  useEffect(() => nameRef.current?.focus({ preventScroll: true }), []);
  const order = usePhoneOrder(
    {
      distributorId: distributor.id,
      authorUid,
      plant: distributor.plant,
      coverageRadiusKm: distributor.coverageRadiusKm,
      products,
      onPlaced,
    },
    draft,
  );
  const { form, errors, change } = order;
  useFocusFirstInvalid(rootRef, errors);
  const place = useCallback(
    (point: { lat: number; lng: number }, label?: string) =>
      change({
        point,
        ...(label && form.addressLine.trim() === '' ? { addressLine: label } : {}),
      }),
    [change, form.addressLine],
  );
  const total =
    order.totalCents === null ? '' : formatMoney(order.totalCents, distributor.currency);
  const minutes = form.point ? promisedMinutesFor(distributor.plant, form.point) : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isOnline) order.send();
  };

  return (
    <div ref={rootRef} className="flex flex-col gap-5">
      <h2 className="text-xl font-extrabold">Pedido por teléfono</h2>
      {/* The search and the coordinates of the pin are forms of their own, and a form cannot hold
          another one: only the fields are this form, and "Registrar pedido" points at it by id. */}
      <PhoneOrderIntro name={distributor.name} phone={distributor.contactPhone} />
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <PhoneOrderFields form={form} errors={errors} change={change} nameRef={nameRef} />
      </form>
      <div
        data-invalid={errors.point ? 'true' : undefined}
        tabIndex={errors.point ? -1 : undefined}
      >
        <PhoneOrderPin
          point={form.point}
          isOutside={order.isOutside}
          error={errors.point}
          onPlace={place}
        />
      </div>
      <div
        className="flex flex-col gap-2"
        data-invalid={errors.cart ? 'true' : undefined}
        tabIndex={errors.cart ? -1 : undefined}
      >
        <h3 className="font-heading text-lg font-bold">Productos</h3>
        <PhoneOrderProducts
          products={products}
          cart={form.cart}
          onChange={(cart) => change({ cart })}
        />
        {errors.cart && <FieldError id="phone-cart-error">{errors.cart}</FieldError>}
      </div>
      {order.totalCents !== null && (
        <div className="flex flex-col gap-1">
          <p className="flex items-baseline justify-between font-heading text-2xl font-extrabold">
            <span>Total</span>
            <span className="tabular-nums">{total}</span>
          </p>
          <PhoneOrderTotalNotice total={total} minutes={minutes} name={distributor.name} />
        </div>
      )}
      {order.problem && <InlineAlert tone="error">{order.problem}</InlineAlert>}
      {!isOnline && (
        <InlineAlert tone="info">Sin conexión: no se puede registrar ahora.</InlineAlert>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          form={FORM_ID}
          loading={order.isSending}
          loadingLabel="Registrando…"
          disabled={!isOnline}
        >
          Registrar pedido
        </Button>
        <Button variant="line" onClick={onDiscard}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
