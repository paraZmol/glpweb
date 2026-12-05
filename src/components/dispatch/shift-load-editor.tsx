import { Minus, Plus, TriangleAlert } from 'lucide-react';
import type { ApprovalLine } from '@/features/shifts/approval-stock';
import { GLYPH_STROKE, ICON_STROKE } from '@/lib/icons';

const STEP =
  'press-stepper grid size-11 shrink-0 place-items-center rounded-full bg-card text-foreground inset-ring-[1.5px] inset-ring-border transition-colors motion-instant hover:bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:opacity-40';

type ShiftLoadEditorProps = {
  lines: readonly ApprovalLine[];
  /** What the driver declared, by product: the most the office lets it take. */
  declared: Readonly<Record<string, number>>;
  onChange: (productId: string, quantity: number) => void;
  /** False while another decision of this shift is in flight or the distributor is read-only. */
  isEnabled: boolean;
};

/**
 * The load of a shift against the plant: what the driver asks for, what the office counts (it
 * may take fewer) and the full cylinders the plant holds. A product the plant cannot cover says
 * so in words, and the approval waits.
 */
export function ShiftLoadEditor({ lines, declared, onChange, isEnabled }: ShiftLoadEditorProps) {
  return (
    <ul
      aria-label="Carga de la jornada"
      className="flex flex-col divide-y rounded-lg bg-muted px-4"
    >
      {lines.map((line) => {
        const isAtLimit = line.quantity >= (declared[line.productId] ?? 0);
        return (
          <li key={line.productId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-semibold wrap-anywhere">{line.label}</p>
              <p className="text-sm text-muted-foreground tabular-nums">
                Pidió {declared[line.productId] ?? 0} · en planta {line.plantFull} llenos
              </p>
              {isAtLimit && isEnabled && (
                <p id={`limit-${line.productId}`} className="mt-1 text-sm text-muted-foreground">
                  No puede pasar de lo que pidió.
                </p>
              )}
              {line.isShort && (
                <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-state-danger-text">
                  <TriangleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                    strokeWidth={GLYPH_STROKE}
                  />
                  En planta faltan {line.quantity - line.plantFull}.
                </p>
              )}
            </div>
            <div
              role="group"
              aria-label={`Cantidad de ${line.label}`}
              className="flex items-center gap-3"
            >
              <button
                type="button"
                className={STEP}
                disabled={!isEnabled || line.quantity === 0}
                onClick={() => onChange(line.productId, line.quantity - 1)}
              >
                <Minus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
                <span className="sr-only">Quitar uno</span>
              </button>
              <output
                aria-live="polite"
                className="min-w-8 text-center font-heading text-xl font-extrabold tabular-nums"
              >
                {line.quantity}
              </output>
              <button
                type="button"
                className={STEP}
                disabled={!isEnabled || isAtLimit}
                aria-describedby={isAtLimit && isEnabled ? `limit-${line.productId}` : undefined}
                onClick={() => onChange(line.productId, line.quantity + 1)}
              >
                <Plus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
                <span className="sr-only">Agregar uno</span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
