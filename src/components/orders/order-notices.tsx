import { ChevronDown } from 'lucide-react';
import { TextLink } from '@/components/common/text-link';
import type { PublicDistributor } from '@/domain/tenancy/types';
import {
  CANCEL_NOTICE,
  CONNECT_NOTICE,
  conditionsSummary,
  dataNotice,
  DRIVER_DATA_NOTICE,
  estimateNotice,
  FULL_NOTICE,
  paymentNotice,
  REFILL_NOTICE,
} from '@/features/orders/order-copy';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';

type OrderNoticesProps = {
  distributor: PublicDistributor;
  hasRefill: boolean;
  hasFull: boolean;
  /** Promised minutes of the chosen address; null until there is one. */
  minutes: number | null;
  /** Whether the conditions are unfolded: kept by the screen, so a reload of the form under it
   * (profile and addresses arriving) never folds them again in the reader's face. */
  conditionsOpen: boolean;
  onConditionsToggle: (open: boolean) => void;
};

/**
 * The texts of docs/legal/avisos-pedidos.md §1 that stand before the button: what is said in
 * plain sight first, and the conditions folded in a native `<details>` (closed, but its text is
 * in the page and a keyboard opens it).
 */
export function OrderNotices({
  distributor,
  hasRefill,
  hasFull,
  minutes,
  conditionsOpen,
  onConditionsToggle,
}: OrderNoticesProps) {
  const { name } = distributor;
  return (
    <div className="flex flex-col gap-3 text-[0.9375rem] text-muted-foreground">
      <ul className="flex flex-col gap-2.5">
        <li>{paymentNotice(name)}</li>
        {minutes !== null && <li>{estimateNotice(minutes)}</li>}
        {hasRefill && <li>{REFILL_NOTICE}</li>}
        <li>{CANCEL_NOTICE}</li>
        <li>
          {dataNotice(name)} Más en la{' '}
          <TextLink to={ROUTES.privacy} newTab>
            Política de privacidad
          </TextLink>
          .
        </li>
      </ul>
      <details
        className="group rounded-lg bg-muted"
        open={conditionsOpen}
        onToggle={(event) => onConditionsToggle(event.currentTarget.open)}
      >
        <summary
          data-focus-key="conditions"
          className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-2 font-semibold text-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid [&::-webkit-details-marker]:hidden"
        >
          {conditionsSummary(hasFull)}
          <ChevronDown
            aria-hidden="true"
            className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            strokeWidth={ICON_STROKE}
          />
        </summary>
        <ul className="flex flex-col gap-2.5 px-4 pt-1 pb-4">
          {hasFull && <li>{FULL_NOTICE}</li>}
          <li>{CONNECT_NOTICE}</li>
          <li>{DRIVER_DATA_NOTICE}</li>
        </ul>
      </details>
    </div>
  );
}

/** What the lines of a saved order ask the customer to know: the refill and the full cylinder. */
export function OrderLineNotices({ hasRefill, hasFull }: { hasRefill: boolean; hasFull: boolean }) {
  if (!hasRefill && !hasFull) return null;
  return (
    <ul className="mt-3 flex flex-col gap-2 border-t pt-3 text-[0.9375rem] text-muted-foreground">
      {hasRefill && <li>{REFILL_NOTICE}</li>}
      {hasFull && <li>{FULL_NOTICE}</li>}
    </ul>
  );
}
