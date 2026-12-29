import { formatMoney } from '@/domain/money/format';
import { cylinderCount } from '@/domain/orders/lines';
import type { Order } from '@/domain/orders/order';
import { PromotionBadge } from '@/components/promotions/promotion-card';
import { SALE_MODE_LABEL } from '@/features/orders/order-copy';

/** What the order takes: each line with its quantity and how it is sold, and the total. */
export function OrderLines({ order, withTotal = true }: { order: Order; withTotal?: boolean }) {
  const balloons = cylinderCount(order.lines);
  return (
    <div>
      <ul aria-label="Productos del pedido" className="flex flex-col divide-y-2 divide-border">
        {order.lines.map((line, index) => (
          <li key={`${line.productId}-${line.saleMode}-${index}`} className="py-2.5 first:pt-0">
            <p className="text-lg font-bold wrap-anywhere">
              <span className="tabular-nums">{line.quantity}</span> × {line.name} · {line.brand}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {SALE_MODE_LABEL[line.saleMode]}
              {/* What is charged is the frozen total; the badge says why it is below the list,
                  with the name of the promotion frozen in the line (user 2026-12-13). */}
              {line.discountCents > 0 && (
                <PromotionBadge>{line.unitPriceCents === 0 ? 'Gratis' : 'Oferta'}</PromotionBadge>
              )}
              {line.discountCents > 0 && line.promotionTitle && (
                <span className="font-semibold text-foreground wrap-anywhere">
                  {line.promotionTitle}
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
      {withTotal && (
        <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t-2 border-foreground pt-3 font-heading text-2xl font-extrabold">
          <span>
            Total{' '}
            <span className="text-base font-bold text-muted-foreground">
              ({balloons} {balloons === 1 ? 'balón' : 'balones'})
            </span>
          </span>
          <span className="ml-auto whitespace-nowrap tabular-nums">
            {formatMoney(order.totalCents, order.currency)}
          </span>
        </p>
      )}
    </div>
  );
}
