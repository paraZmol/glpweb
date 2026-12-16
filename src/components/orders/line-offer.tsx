import { PromotionBadge } from '@/components/promotions/promotion-card';
import { formatMoney } from '@/domain/money/format';
import { MAX_PROMOTIONS_PER_ORDER } from '@/domain/orders/constants';
import type { LeftOutCause } from '@/domain/orders/promotion-pricer';
import {
  lineLeftOutNotice,
  offerLeftOutNotice,
  promotionCapNotice,
} from '@/features/orders/order-copy';
import type { OrderLine } from '@/domain/orders/lines';
import { cn } from '@/lib/utils';

// How a line that took a promotion reads on every screen of an order (PLAN 4.2, marketing §3.1):
// the real list price struck through as the "antes" (H2), what is paid, "Oferta" and the name of
// the promotion frozen with the line (user 2026-12-13). Everything comes from the frozen line:
// nothing is recalculated.

type Priced = Pick<
  OrderLine,
  | 'quantity'
  | 'listPriceCents'
  | 'unitPriceCents'
  | 'discountCents'
  | 'promotionId'
  | 'promotionTitle'
>;

/** What the line costs; with a discount, the list amount struck through before it. */
export function LinePrice({
  line,
  currency,
  className,
}: {
  line: Priced;
  currency: string;
  className?: string;
}) {
  const paid = formatMoney(line.unitPriceCents * line.quantity, currency);
  if (line.discountCents <= 0) {
    return <p className={cn('font-heading font-bold tabular-nums', className)}>{paid}</p>;
  }
  return (
    <p className={cn('flex flex-col items-end font-heading tabular-nums', className)}>
      <s className="text-sm font-semibold text-muted-foreground">
        <span className="sr-only">Antes </span>
        {formatMoney(line.listPriceCents * line.quantity, currency)}
      </s>
      <span className="font-bold">
        <span className="sr-only">Ahora </span>
        {paid}
      </span>
    </p>
  );
}

/**
 * "Oferta: Precio especial · Ahorras S/ 4.00" under a line with a discount. The title is the one
 * frozen in the line, or `title` where the screen prices a cart that is not an order yet; an order
 * made before titles were frozen reads «Oferta» alone. The paid units of "lleva X, paga Y" carry
 * no discount: their free line says it.
 */
export function LineOffer({
  line,
  currency,
  title,
}: {
  line: Priced;
  currency: string;
  title?: string;
}) {
  if (line.promotionId === null || line.discountCents <= 0) return null;
  const saving = formatMoney(line.discountCents, currency);
  const name = title ?? line.promotionTitle;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
      <PromotionBadge>{line.unitPriceCents === 0 ? 'Gratis' : 'Oferta'}</PromotionBadge>
      <span className="wrap-anywhere">
        {name ? `${name} · ` : ''}Ahorras {saving}
      </span>
    </p>
  );
}

/** "Ahorras S/ 8.00 con ofertas" next to the total, when the order saves something. */
export function OrderSaving({
  discountCents,
  currency,
  className,
}: {
  discountCents: number;
  currency: string;
  className?: string;
}) {
  if (discountCents <= 0) return null;
  return (
    <p className={cn('font-semibold', className)}>
      Ahorras {formatMoney(discountCents, currency)} con ofertas.
    </p>
  );
}

/**
 * Said where the order is priced when more offers apply than one order takes: a product may show
 * an offer the order does not get (user 2026-12-13). Only for the cap of offers; a line left out
 * because of the lines of the order says so on the line itself.
 */
export function PromotionCapNote({
  leftOut,
  className,
}: {
  leftOut: ReadonlyMap<string, LeftOutCause>;
  className?: string;
}) {
  if (![...leftOut.values()].includes('offerCap')) return null;
  return (
    <p className={cn('text-[0.9375rem] text-muted-foreground', className)}>
      {promotionCapNotice(MAX_PROMOTIONS_PER_ORDER)}
    </p>
  );
}

/** Next to an offer the order does not take: it would charge the list price (2026-12-14). */
export function OfferLeftOut({
  cause,
  listPriceCents,
  currency,
}: {
  cause: LeftOutCause;
  listPriceCents: number;
  currency: string;
}) {
  return (
    <p className="text-sm font-semibold">
      {offerLeftOutNotice(cause, MAX_PROMOTIONS_PER_ORDER, formatMoney(listPriceCents, currency))}
    </p>
  );
}

/** Under the line of the summary that stays at list price for the same reason. */
export function LineLeftOut({ cause }: { cause: LeftOutCause }) {
  return (
    <p className="mt-1 text-sm font-semibold">
      {lineLeftOutNotice(cause, MAX_PROMOTIONS_PER_ORDER)}
    </p>
  );
}
