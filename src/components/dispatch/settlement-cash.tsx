import { currencySymbol, formatMoney } from '@/domain/money/format';
import { PAYMENT_METHODS } from '@/domain/orders/payment';
import type { ShiftTally } from '@/domain/shifts/tally';
import { PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { cashMismatchLabel } from '@/features/shifts/settlement-copy';
import { CountField } from './count-field';

type SettlementCashProps = {
  tally: ShiftTally;
  currency: string;
  value: string;
  onChange: (value: string) => void;
  cashCents: number | null;
  mismatchCents: number | null;
  showsMissing: boolean;
  disabled: boolean;
};

/**
 * The money of the shift, owner only (glp-domain §6.14): what was collected by method, and the
 * cash received against the cash of the delivered orders. Yape and Plin are already in the
 * distributor's account: only cash is handed over.
 */
export function SettlementCash(props: SettlementCashProps) {
  const { tally, currency, value, cashCents, mismatchCents, showsMissing } = props;
  const error =
    cashCents !== null
      ? undefined
      : value.trim() !== ''
        ? 'Escribe el monto en soles. Por ejemplo, 134 o 134.50.'
        : showsMissing
          ? 'Escribe cuánto efectivo recibiste.'
          : undefined;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">Efectivo</h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {tally.deliveredOrders === 1
            ? '1 pedido entregado'
            : `${tally.deliveredOrders} pedidos entregados`}
        </p>
      </div>
      <dl className="flex flex-col divide-y rounded-lg bg-muted px-4">
        {PAYMENT_METHODS.map((method) => (
          <div key={method} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">Cobrado con {PAYMENT_LABELS[method]}</dt>
            <dd className="font-semibold tabular-nums">
              {formatMoney(tally.collectedCents[method], currency)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        Yape y Plin ya están en la cuenta de la distribuidora: solo se entrega el efectivo.
      </p>
      <CountField
        isMoney
        prefix={currencySymbol(currency)}
        label="Efectivo recibido"
        value={value}
        onChange={props.onChange}
        expected={`Esperado ${formatMoney(tally.cashToHandOverCents, currency)}`}
        mismatch={mismatchCents}
        mismatchLabel={cashMismatchLabel(mismatchCents ?? 0, currency)}
        error={error}
        disabled={props.disabled}
      />
    </div>
  );
}
