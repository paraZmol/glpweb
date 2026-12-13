import { PromotionBadge } from '@/components/promotions/promotion-card';
import { formatMoney } from '@/domain/money/format';
import type { OrderLine } from '@/domain/orders/lines';
import { cn } from '@/lib/utils';

// How a line that took a promotion reads on every screen of an order (PLAN 4.2, marketing §3.1):
// the real list price struck through as the "antes" (H2), what is paid, and "Oferta". Everything
// comes from the frozen line: nothing is recalculated.

type Priced = Pick<
  OrderLine,
  'quantity' | 'listPriceCents' | 'unitPriceCents' | 'discountCents' | 'promotionId'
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
 * "Oferta: Precio especial · Ahorras S/ 4.00" under a line with a discount; the title only where
 * the screen still has the promotion (the order form). The paid units of "lleva X, paga Y" carry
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
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
      <PromotionBadge>{line.unitPriceCents === 0 ? 'Gratis' : 'Oferta'}</PromotionBadge>
      <span className="wrap-anywhere">
        {title ? `${title} · ` : ''}Ahorras {saving}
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
