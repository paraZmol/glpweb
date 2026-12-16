import { Panel } from '@/components/layout/page-header';
import type { Product } from '@/domain/catalog/product';
import { productLabel } from '@/features/shifts/approval-stock';
import type { CountKind, DraftLine, SettlementDraft } from '@/features/shifts/settlement-draft';
import { unitsMismatchLabel } from '@/features/shifts/settlement-copy';
import { CountField } from './count-field';

type SettlementProductRowProps = {
  line: DraftLine;
  /** "Balón 10 kg · Marca Uno". */
  label: string;
  typed: { returnedFull: string; emptiesReceived: string };
  onChange: (kind: CountKind, value: string) => void;
  /** Blank counts are pointed out only once the owner tried to settle. */
  showsMissing: boolean;
  disabled: boolean;
};

const MISSING = 'Escribe cuántos contaste.';

/** One product of the load: what went out and was delivered, and what came back counted. */
export function SettlementProductRow(props: SettlementProductRowProps) {
  const { line, label, typed, onChange, showsMissing, disabled } = props;
  const errorOf = (raw: string, counted: number | null) => {
    if (counted !== null) return undefined;
    if (raw.trim() !== '') return 'Escribe un número entero, sin decimales.';
    return showsMissing ? MISSING : undefined;
  };
  return (
    <li className="flex flex-col gap-4 py-5 first:pt-0 last:pb-0">
      <div>
        <h3 className="font-heading text-lg font-bold wrap-anywhere">{label}</h3>
        <p className="text-sm text-muted-foreground tabular-nums">
          Salió con {line.leftWith} · entregó {line.delivered}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CountField
          label="Llenos devueltos"
          value={typed.returnedFull}
          onChange={(value) => onChange('returnedFull', value)}
          expected={`Esperado ${line.expectedFull}`}
          mismatch={line.fullMismatch}
          mismatchLabel={unitsMismatchLabel(line.fullMismatch ?? 0)}
          error={errorOf(typed.returnedFull, line.returnedFull)}
          disabled={disabled}
        />
        <CountField
          label="Vacíos recibidos"
          value={typed.emptiesReceived}
          onChange={(value) => onChange('emptiesReceived', value)}
          expected={`Esperado ${line.expectedEmpties}`}
          mismatch={line.emptiesMismatch}
          mismatchLabel={unitsMismatchLabel(line.emptiesMismatch ?? 0)}
          error={errorOf(typed.emptiesReceived, line.emptiesReceived)}
          disabled={disabled}
        />
      </div>
    </li>
  );
}

type SettlementProductsProps = {
  lines: readonly DraftLine[];
  products: readonly Product[];
  draft: SettlementDraft;
  onChange: (productId: string) => (kind: CountKind, value: string) => void;
  showsMissing: boolean;
  disabled: boolean;
};

/** Every product the shift went out with, counted. */
export function SettlementProducts(props: SettlementProductsProps) {
  const { lines, products, draft } = props;
  return (
    <Panel dense>
      <h2 className="mb-5 text-lg font-bold">Balones</h2>
      <ul className="flex flex-col divide-y">
        {lines.map((line) => (
          <SettlementProductRow
            key={line.productId}
            line={line}
            label={productLabel(
              products.find((product) => product.id === line.productId),
              line.productId,
            )}
            typed={{
              returnedFull: draft.returnedFull[line.productId] ?? '',
              emptiesReceived: draft.emptiesReceived[line.productId] ?? '',
            }}
            onChange={props.onChange(line.productId)}
            showsMissing={props.showsMissing}
            disabled={props.disabled}
          />
        ))}
      </ul>
    </Panel>
  );
}
