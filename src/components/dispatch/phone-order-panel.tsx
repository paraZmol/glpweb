import { type FormEvent, useCallback, useEffect, useRef } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { FieldError, TextField } from '@/components/common/text-field';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import {
  ADDRESS_LINE_MAX_LENGTH,
  ADDRESS_REFERENCE_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
} from '@/domain/tenancy/constants';
import { type PhoneDraft, usePhoneOrder } from '@/features/orders/use-phone-order';
import { useFocusFirstInvalid } from '@/lib/use-focus-first-invalid';
import { useOnlineStatus } from '@/lib/use-online-status';
import { PhoneOrderPin } from './phone-order-pin';
import { PhoneOrderProducts } from './phone-order-products';

type PhoneOrderPanelProps = {
  distributor: {
    id: string;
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
  const formRef = useRef<HTMLFormElement>(null);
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
  useFocusFirstInvalid(formRef, errors);
  const place = useCallback(
    (point: { lat: number; lng: number }, label?: string) =>
      change({
        point,
        ...(label && form.addressLine.trim() === '' ? { addressLine: label } : {}),
      }),
    [change, form.addressLine],
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isOnline) order.send();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <h2 className="text-xl font-extrabold">Pedido por teléfono</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          ref={nameRef}
          label="Nombre de quien llama"
          name="customerName"
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          value={form.name}
          onChange={(event) => change({ name: event.target.value })}
          error={errors.name}
        />
        <TextField
          label="Celular"
          name="customerPhone"
          type="tel"
          inputMode="tel"
          value={form.phone}
          onChange={(event) => change({ phone: event.target.value })}
          error={errors.phone}
          hint="Nueve dígitos, empieza con 9."
        />
      </div>
      <TextField
        label="Dirección"
        name="addressLine"
        maxLength={ADDRESS_LINE_MAX_LENGTH}
        value={form.addressLine}
        onChange={(event) => change({ addressLine: event.target.value })}
        error={errors.addressLine}
        hint="Calle, número y distrito."
      />
      <TextField
        label="Referencia (opcional)"
        name="reference"
        maxLength={ADDRESS_REFERENCE_MAX_LENGTH}
        value={form.reference}
        onChange={(event) => change({ reference: event.target.value })}
        error={errors.reference}
        hint="Por ejemplo: portón verde, frente al parque."
      />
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
        <p className="flex items-baseline justify-between font-heading text-2xl font-extrabold">
          <span>Total</span>
          <span className="tabular-nums">
            {formatMoney(order.totalCents, distributor.currency)}
          </span>
        </p>
      )}
      {order.problem && <InlineAlert tone="error">{order.problem}</InlineAlert>}
      {!isOnline && (
        <InlineAlert tone="info">Sin conexión: no se puede registrar ahora.</InlineAlert>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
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
    </form>
  );
}
