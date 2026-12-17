import { Banknote } from 'lucide-react';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import { PAYMENT_METHODS } from '@/domain/orders/payment';
import { loadLines } from '@/domain/shifts/load';
import type { ShiftTally } from '@/domain/shifts/tally';
import { PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { ICON_STROKE } from '@/lib/icons';
import { DriverPanel } from './driver-panel';
import { productLabel } from './product-label';

const CELL = 'py-2.5 pl-3 text-right font-heading text-xl font-extrabold tabular-nums';
const HEAD = 'pb-2 pl-3 text-right text-sm font-bold whitespace-nowrap text-muted-foreground';
const SUBTITLE = 'mb-3 text-lg font-bold';
const TO_THE_PLANT = 'Ve a planta: ahí cuentan contigo lo que devuelves y cierran la jornada.';

type ShiftTallyViewProps = {
  tally: ShiftTally;
  products: readonly Product[] | null;
  currency: string;
};

function LoadTable({ tally, products }: Pick<ShiftTallyViewProps, 'tally' | 'products'>) {
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">Balones llenos por producto</caption>
      <thead>
        <tr className="border-b-2 border-foreground">
          <th scope="col" className="pb-2 text-left text-sm font-bold text-muted-foreground">
            Producto
          </th>
          <th scope="col" className={HEAD}>
            Salida
          </th>
          <th scope="col" className={HEAD}>
            Entregados
          </th>
          <th scope="col" className={HEAD}>
            Quedan
          </th>
        </tr>
      </thead>
      <tbody className="divide-y-2 divide-border">
        {loadLines(tally.leftWith).map(({ productId, quantity }) => (
          <tr key={productId}>
            <th scope="row" className="py-2.5 text-left font-semibold wrap-anywhere">
              {productLabel(products, productId)}
            </th>
            <td className={CELL}>{quantity}</td>
            <td className={CELL}>{tally.delivered[productId] ?? 0}</td>
            <td className={CELL}>{tally.stillHas[productId] ?? 0}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The driver's "cuadre" (PLAN 5.5, glp-domain §4): first the cash it hands over and where to go,
 * then went out with, delivered and still has by product, the empties it hands over and what it
 * collected by method. Phone: one column; desktop: the cylinders on the left, the money on the
 * right.
 */
export function ShiftTallyView({ tally, products, currency }: ShiftTallyViewProps) {
  const empties = loadLines(tally.emptiesExpected);
  return (
    <DriverPanel label="Tu cuadre" className="flex max-w-5xl flex-col gap-6">
      <h2 className="text-2xl font-extrabold">Tu cuadre.</h2>
      {/* What the driver does next comes first: the cash it hands over and where. */}
      <div className="flex max-w-xl flex-col gap-3">
        <div className="flex items-center gap-4 rounded-lg bg-foreground p-4 text-background">
          <Banknote aria-hidden="true" className="size-8 shrink-0" strokeWidth={ICON_STROKE} />
          <p className="flex flex-col">
            <span className="font-bold">Efectivo a entregar</span>
            <span className="font-heading text-3xl font-extrabold tabular-nums">
              {formatMoney(tally.cashToHandOverCents, currency)}
            </span>
          </p>
        </div>
        <p className="text-lg font-semibold">{TO_THE_PLANT}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <div className="flex flex-col gap-6">
          <LoadTable tally={tally} products={products} />
          <section aria-label="Vacíos a entregar">
            <h3 className={SUBTITLE}>Vacíos a entregar</h3>
            {empties.length === 0 ? (
              <p className="text-lg">Ninguno: no entregaste recargas.</p>
            ) : (
              <ul className="flex flex-col divide-y-2 divide-border">
                {empties.map(({ productId, quantity }) => (
                  <li key={productId} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="font-semibold wrap-anywhere">
                      {productLabel(products, productId)}
                    </span>
                    <span className="font-heading text-xl font-extrabold tabular-nums">
                      {quantity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <section aria-label="Lo que cobraste" className="flex flex-col gap-4">
          <h3 className={SUBTITLE}>
            Cobraste en {tally.deliveredOrders} {tally.deliveredOrders === 1 ? 'pedido' : 'pedidos'}
          </h3>
          <dl className="flex flex-col divide-y-2 divide-border">
            {PAYMENT_METHODS.map((method) => (
              <div key={method} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="font-semibold">{PAYMENT_LABELS[method]}</dt>
                <dd className="font-heading text-xl font-extrabold tabular-nums">
                  {formatMoney(tally.collectedCents[method], currency)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-[0.9375rem] font-semibold text-muted-foreground">
            Yape y Plin ya están en la cuenta de la distribuidora: solo entregas el efectivo.
          </p>
        </section>
      </div>
    </DriverPanel>
  );
}
