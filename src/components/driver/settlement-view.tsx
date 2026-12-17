import { TextLink } from '@/components/common/text-link';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import type { SettlementLine, ShiftSettlement } from '@/domain/shifts/settlement';
import { settlementFooter, settlementHeading } from '@/features/shifts/driver-shift-copy';
import { odometerCorrections } from '@/features/shifts/settlement-odometer';
import { formatKm } from '@/features/shifts/shift-messages';
import { ROUTES } from '@/lib/routes';
import { DriverPanel } from './driver-panel';
import { productLabel } from './product-label';

type SettlementViewProps = {
  settlement: ShiftSettlement;
  products: readonly Product[] | null;
  distributorName: string;
  currency: string;
  /** "11 dic 2026": the day of the shift. */
  dateText: string;
};

/** "3 de 4 · faltan 1" / "4 de 4": what came back against what was expected, never colour alone. */
function counted(got: number, expected: number): string {
  const base = `${got} de ${expected}`;
  if (got === expected) return base;
  return got < expected
    ? `${base} · faltan ${expected - got}`
    : `${base} · sobran ${got - expected}`;
}

function Line({ label, line }: { label: string; line: SettlementLine }) {
  return (
    <li className="flex flex-col gap-1 py-3">
      <span className="font-bold wrap-anywhere">{label}</span>
      <span className="tabular-nums">
        Llenos devueltos: {counted(line.returnedFull, line.expectedFull)}
      </span>
      <span className="tabular-nums">
        Vacíos entregados: {counted(line.emptiesReceived, line.expectedEmpties)}
      </span>
    </li>
  );
}

function cashDifference(mismatchCents: number, currency: string): string {
  if (mismatchCents === 0) return 'Sin diferencia';
  const amount = formatMoney(Math.abs(mismatchCents), currency);
  return mismatchCents < 0 ? `Faltan ${amount}` : `Sobran ${amount}`;
}

/**
 * The owner's settlement of one of the driver's shifts, as the driver reads it (PLAN 5.5,
 * avisos-pedidos §9.8): what came back by product, the cash, any difference and its note.
 * Read-only: Hornilla does not change it.
 */
export function SettlementView(props: SettlementViewProps) {
  const { settlement, products, distributorName, currency, dateText } = props;
  return (
    <DriverPanel label="Liquidación" className="flex max-w-5xl flex-col gap-5">
      <p className="text-xl font-extrabold text-balance">
        {settlementHeading(dateText, distributorName)}
      </p>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <ul aria-label="Balones" className="flex flex-col divide-y-2 divide-border">
          {Object.entries(settlement.lines).map(([productId, line]) => (
            <Line key={productId} label={productLabel(products, productId)} line={line} />
          ))}
        </ul>
        <dl className="flex flex-col divide-y-2 divide-border">
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="font-semibold">Efectivo esperado</dt>
            <dd className="font-heading text-xl font-extrabold tabular-nums">
              {formatMoney(settlement.expectedCashCents, currency)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="font-semibold">Efectivo entregado</dt>
            <dd className="font-heading text-xl font-extrabold tabular-nums">
              {formatMoney(settlement.cashReceivedCents, currency)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="font-semibold">Diferencia</dt>
            <dd className="font-bold tabular-nums">
              {cashDifference(settlement.cashMismatchCents, currency)}
            </dd>
          </div>
        </dl>
      </div>
      {settlement.note && (
        <p className="rounded-lg bg-muted p-4 text-lg wrap-anywhere">
          <span className="block text-sm font-bold text-muted-foreground">
            Nota de la diferencia
          </span>
          {settlement.note}
        </p>
      )}
      {odometerCorrections(settlement).map((correction) => (
        <p key={correction.label} className="text-lg tabular-nums">
          Kilometraje de {correction.label.toLowerCase()} corregido:{' '}
          <span className="font-bold">{formatKm(correction.finalKm)}</span> (anotaste{' '}
          {formatKm(correction.declaredKm)}).
        </p>
      ))}
      <p className="text-[0.9375rem] font-semibold text-muted-foreground">
        {settlementFooter(distributorName)} (
        <TextLink to={ROUTES.contact} className="text-foreground">
          Contacto
        </TextLink>
        ).
      </p>
    </DriverPanel>
  );
}
