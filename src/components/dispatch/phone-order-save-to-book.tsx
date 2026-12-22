import type { Ref } from 'react';
import { CheckboxField } from '@/components/common/checkbox-field';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';

type SaveToBookProps = {
  checked: boolean;
  distributorName: string;
  onChange: (checked: boolean) => void;
  /** Said in place of the line under the box (the book's own "Crear ficha" requires the box). */
  error?: string | undefined;
  boxRef?: Ref<HTMLInputElement>;
  /** False in the book, where no order is registered: the script leaves out "Si no acepta…". */
  withOrder?: boolean;
};

/**
 * "Guardar en la libreta de clientes": what to read to the person first (folded), the box
 * (unticked) and, always in view, the line that points back to that text
 * (docs/legal/avisos-pedidos.md §3b).
 */
export function PhoneOrderSaveToBook(props: SaveToBookProps) {
  const { checked, distributorName, onChange, error, boxRef, withOrder = true } = props;
  return (
    <div className="flex flex-col gap-3">
      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-semibold">
          {PHONE_BOOK_COPY.scriptTitle}
        </summary>
        <p className="text-muted-foreground">{PHONE_BOOK_COPY.script(distributorName)}</p>
        {withOrder && <p className="mt-2 font-semibold">{PHONE_BOOK_COPY.scriptAfter}</p>}
      </details>
      <CheckboxField
        ref={boxRef}
        name="saveToBook"
        checked={checked}
        error={error}
        onChange={(event) => onChange(event.target.checked)}
      >
        {PHONE_BOOK_COPY.saveLabel}
      </CheckboxField>
      {!error && <p className="pl-9 text-sm text-muted-foreground">{PHONE_BOOK_COPY.saveHint}</p>}
    </div>
  );
}
