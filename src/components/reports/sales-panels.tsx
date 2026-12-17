import { SALE_MODE_NAMES } from '@/components/catalog/sale-mode-selector';
import { Panel } from '@/components/layout/page-header';
import { formatMoney } from '@/domain/money/format';
import { PAYMENT_METHODS } from '@/domain/orders/payment';
import type { SalesReport } from '@/domain/reports/sales';
import { PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { countLabel } from '@/features/reports/report-copy';
import { BarList } from './bar-list';
import { PanelTitle } from './operation-panels';

const CELL = 'py-3 pl-3 text-right tabular-nums first:pl-0 first:text-left';
const HEAD = `${CELL} text-sm font-semibold text-muted-foreground`;

/** The owner's money by way of payment, and what the promotions took off (PLAN 8.1). */
export function PaymentsPanel({ sales }: { sales: SalesReport }) {
  const rows = PAYMENT_METHODS.map((method) => ({
    key: method,
    label: PAYMENT_LABELS[method],
    value: sales.byMethod[method].cents,
    valueText: formatMoney(sales.byMethod[method].cents, sales.currency),
    detail: countLabel(sales.byMethod[method].count, 'pedido', 'pedidos'),
  }));
  return (
    <Panel dense>
      <section aria-labelledby="ventas-por-medio">
        <PanelTitle id="ventas-por-medio">Ventas por medio de pago</PanelTitle>
        <BarList
          label="Ventas por medio de pago"
          rows={rows}
          total={sales.totalCents}
          className="mt-4"
        />
        <div className="mt-5 flex items-baseline justify-between gap-3 rounded-lg bg-muted px-4 py-3">
          <span className="font-semibold">Descuentos de promociones</span>
          <span className="font-heading font-bold tabular-nums">
            {formatMoney(sales.discountCents, sales.currency)}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Lo que las promociones rebajaron del precio de lista. Las ventas ya lo descuentan.
        </p>
      </section>
    </Panel>
  );
}

/** What each product brought in, sold as refill or as a full cylinder, most first. */
export function ProductsPanel({ sales }: { sales: SalesReport }) {
  return (
    <Panel dense>
      <section aria-labelledby="ventas-por-producto">
        <PanelTitle id="ventas-por-producto">Ventas por producto</PanelTitle>
        {sales.products.length === 0 ? (
          <p className="mt-3 text-muted-foreground">Ninguna venta entregada en estos días.</p>
        ) : (
          <table className="mt-2 w-full border-collapse">
            <caption className="sr-only">Ventas por producto y forma de venta</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className={HEAD}>
                  Producto
                </th>
                <th scope="col" className={HEAD}>
                  Balones
                </th>
                <th scope="col" className={HEAD}>
                  Ventas
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sales.products.map((product) => (
                <tr key={`${product.productId}:${product.saleMode}`}>
                  <th scope="row" className={`${CELL} font-normal`}>
                    <span className="block font-semibold wrap-anywhere">
                      {product.name} · {product.brand}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {SALE_MODE_NAMES[product.saleMode]}
                    </span>
                  </th>
                  <td className={CELL}>{product.units.toLocaleString('es-PE')}</td>
                  <td className={`${CELL} font-heading font-bold`}>
                    {formatMoney(product.cents, sales.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Panel>
  );
}
