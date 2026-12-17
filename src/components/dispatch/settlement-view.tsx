import { CircleCheck } from 'lucide-react';
import { Panel } from '@/components/layout/page-header';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import type { ShiftSettlement } from '@/domain/shifts/settlement';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { productLabel } from '@/features/shifts/approval-stock';
import { cashMismatchLabel, unitsMismatchLabel } from '@/features/shifts/settlement-copy';
import { odometerCorrections } from '@/features/shifts/settlement-odometer';
import { formatKm } from '@/features/shifts/shift-messages';
import { formatDateTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { MismatchTag } from './mismatch-tag';

type SettlementViewProps = {
  settlement: ShiftSettlement;
  products: readonly Product[];
  currency: string;
};

function Count(props: { term: string; counted: string; expected: string; tag: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
      <dt className="text-muted-foreground">{props.term}</dt>
      <dd className="flex flex-wrap items-center gap-3 tabular-nums">
        <span className="font-semibold">{props.counted}</span>
        <span className="text-sm text-muted-foreground">esperado {props.expected}</span>
        {props.tag}
      </dd>
    </div>
  );
}

/** The odometers the owner corrected when settling, beside what the driver declared. */
function CorrectedOdometers({ settlement }: { settlement: ShiftSettlement }) {
  const corrections = odometerCorrections(settlement);
  if (corrections.length === 0) return null;
  return (
    <div>
      <h3 className="text-[0.9375rem] font-semibold">Kilometraje corregido</h3>
      <dl className="mt-1 flex flex-col gap-1">
        {corrections.map((correction) => (
          <div
            key={correction.label}
            className="flex flex-wrap items-baseline gap-x-2 tabular-nums"
          >
            <dt className="text-muted-foreground">{correction.label}</dt>
            <dd>
              <span className="font-semibold">{formatKm(correction.finalKm)}</span>{' '}
              <span className="text-sm text-muted-foreground">
                declaró {formatKm(correction.declaredKm)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * A settled shift, read-only (PLAN 5.5): it was written once and never changes. The owner only
 * (glp-domain §6.14); the driver reads its own on its screens.
 */
export function SettlementView({ settlement, products, currency }: SettlementViewProps) {
  const lines = Object.entries(settlement.lines).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <Panel dense>
        <p className="mb-4 flex items-center gap-2 font-heading text-lg font-bold">
          <CircleCheck
            aria-hidden="true"
            className="size-5 text-state-free-text"
            strokeWidth={ICON_STROKE}
          />
          Liquidada el {formatDateTime(settlement.settledAt, DEFAULT_TIMEZONE)}
        </p>
        <ul className="flex flex-col divide-y">
          {lines.map(([productId, line]) => (
            <li key={productId} className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-heading text-[1.0625rem] font-bold wrap-anywhere">
                {productLabel(
                  products.find((product) => product.id === productId),
                  productId,
                )}
              </h3>
              <dl className="flex flex-col divide-y">
                <Count
                  term="Llenos devueltos"
                  counted={String(line.returnedFull)}
                  expected={String(line.expectedFull)}
                  tag={
                    <MismatchTag
                      mismatch={line.fullMismatch}
                      label={unitsMismatchLabel(line.fullMismatch)}
                    />
                  }
                />
                <Count
                  term="Vacíos recibidos"
                  counted={String(line.emptiesReceived)}
                  expected={String(line.expectedEmpties)}
                  tag={
                    <MismatchTag
                      mismatch={line.emptiesMismatch}
                      label={unitsMismatchLabel(line.emptiesMismatch)}
                    />
                  }
                />
              </dl>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel dense className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">Efectivo</h2>
        <dl className="flex flex-col divide-y">
          <Count
            term="Recibido"
            counted={formatMoney(settlement.cashReceivedCents, currency)}
            expected={formatMoney(settlement.expectedCashCents, currency)}
            tag={
              <MismatchTag
                mismatch={settlement.cashMismatchCents}
                label={cashMismatchLabel(settlement.cashMismatchCents, currency)}
              />
            }
          />
        </dl>
        <div>
          <h3 className="text-[0.9375rem] font-semibold">Nota de la diferencia</h3>
          <p className="mt-1 wrap-anywhere text-muted-foreground">
            {settlement.note ?? 'Sin nota: todo cuadró.'}
          </p>
        </div>
        <CorrectedOdometers settlement={settlement} />
        <p className="text-sm text-muted-foreground">
          La liquidación queda registrada así y no se cambia desde Hornilla.
        </p>
      </Panel>
    </div>
  );
}
