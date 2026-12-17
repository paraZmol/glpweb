import { Button } from '@/components/common/button';
import { CheckboxField } from '@/components/common/checkbox-field';
import { InlineAlert } from '@/components/common/inline-alert';
import {
  PHONE_FIELDS_NOTICE,
  PHONE_INFORMED_LABEL,
  PHONE_NO_PROMOTIONS_NOTICE,
  PHONE_NO_PROMOTIONS_RETRY,
  PHONE_OUTSIDE_NOTICE,
  PHONE_SCRIPT_TITLE,
  phoneNotice,
  phoneScript,
  phoneTotalNotice,
} from '@/features/orders/phone-order-copy';

// The wording of these notices comes from docs/legal/avisos-pedidos.md §3 and stays as it is; on a
// phone they only take less room: denser type and padding, the same words.
const COMPACT = 'max-lg:gap-2 max-lg:p-3 max-lg:text-sm max-lg:leading-snug';

type PhoneNoticeProps = { name: string; phone: string };

/** What the central tells the caller before noting anything, with the script to read. */
export function PhoneOrderIntro({ name, phone }: PhoneNoticeProps) {
  return (
    <div className="flex flex-col gap-2">
      <InlineAlert tone="info" className={COMPACT}>
        {phoneNotice(name)}
      </InlineAlert>
      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-semibold">{PHONE_SCRIPT_TITLE}</summary>
        <ol className="list-decimal space-y-1 pl-6 text-muted-foreground">
          {phoneScript(name, phone).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </details>
    </div>
  );
}

type PhoneInformedProps = {
  checked: boolean;
  error?: string | undefined;
  onChange: (checked: boolean) => void;
};

/** The reminder to the staff, under the fields: only what is needed, and the box to tick. */
export function PhoneOrderInformed({ checked, error, onChange }: PhoneInformedProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{PHONE_FIELDS_NOTICE}</p>
      <CheckboxField
        name="informed"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        {...(error ? { error } : {})}
      >
        {PHONE_INFORMED_LABEL}
      </CheckboxField>
    </div>
  );
}

type PhoneTotalNoticeProps = { total: string; minutes: number | null; name: string };

/** Next to the total: what to tell the caller about the price and the time. */
export function PhoneOrderTotalNotice({ total, minutes, name }: PhoneTotalNoticeProps) {
  if (minutes === null) return null;
  return <p className="text-sm text-muted-foreground">{phoneTotalNotice(total, minutes, name)}</p>;
}

/** The address is out of the zone: the order is still saved, but the staff must confirm. */
export function PhoneOrderOutside() {
  return (
    <InlineAlert tone="info" className={COMPACT}>
      {PHONE_OUTSIDE_NOTICE}
    </InlineAlert>
  );
}

/**
 * The promotions did not load (user 2026-12-13): the order can still be registered, at list
 * price, and the total on screen is the one written. The button reads them again, busy meanwhile.
 */
export type PromotionsRetry = { retry: () => void; busy: boolean };

export function PhoneOrderNoPromotions({ retry, busy }: PromotionsRetry) {
  return (
    <InlineAlert tone="info" className={COMPACT}>
      <p>{PHONE_NO_PROMOTIONS_NOTICE}</p>
      <Button
        variant="line"
        size="sm"
        className="mt-2 max-lg:mt-1.5"
        loading={busy}
        loadingLabel="Cargando las promociones…"
        onClick={retry}
      >
        {PHONE_NO_PROMOTIONS_RETRY}
      </Button>
    </InlineAlert>
  );
}
