import type { LeftOutCause } from '@/domain/orders/promotion-pricer';
import { lineKey, type OrderLine } from '@/domain/orders/lines';
import type { Promotion } from '@/domain/pricing/promotion';
import { SALE_MODE_LABEL } from '@/features/orders/order-copy';
import { LineLeftOut, LineOffer, LinePrice } from './line-offer';

type SummaryLinesProps = {
  /** The lines as the order would freeze them, promotions applied (`priceCart`). */
  lines: readonly OrderLine[];
  promotions: readonly Promotion[];
  currency: string;
  /** The lines the cap of offers leaves at list price (`CartPricing.leftOut`). */
  leftOut: ReadonlyMap<string, LeftOutCause>;
};

/**
 * The lines of "Tu pedido": a promotion may split what was chosen (the units over its cap, the
 * free unit of "lleva X, paga Y"), so each priced line is shown as it will be frozen, with the
 * name of the promotion it takes (marketing §3.1, "Resumen").
 */
export function SummaryLines({ lines, promotions, currency, leftOut }: SummaryLinesProps) {
  const titleOf = (id: string | null) => promotions.find((p) => p.id === id)?.title;
  return (
    <ul aria-label="Productos del pedido" className="mt-4 flex flex-col divide-y">
      {lines.map((line, index) => (
        <li key={`${line.productId}-${line.saleMode}-${index}`} className="flex gap-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="font-semibold wrap-anywhere">
              {line.quantity} × {line.name} · {line.brand}
            </p>
            <p className="text-sm text-muted-foreground">{SALE_MODE_LABEL[line.saleMode]}</p>
            <LineOffer line={line} currency={currency} title={titleOf(line.promotionId)} />
            {leftOut.has(lineKey(line)) && (
              <LineLeftOut cause={leftOut.get(lineKey(line)) ?? 'lineCap'} />
            )}
          </div>
          <LinePrice line={line} currency={currency} />
        </li>
      ))}
    </ul>
  );
}
