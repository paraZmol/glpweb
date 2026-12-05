import { useId } from 'react';
import { FieldError } from '@/components/common/text-field';
import type { Product } from '@/domain/catalog/product';
import { MAX_LOAD_PRODUCTS } from '@/domain/shifts/constants';
import { typedCylinders, typedProducts } from '@/features/shifts/shift-form';

type LoadFieldsProps = {
  /** The products on sale: the load is of those. */
  products: readonly Product[];
  load: Readonly<Record<string, string>>;
  /** Cylinders the chosen vehicle carries; null before one is chosen. */
  capacity: number | null;
  error?: string;
  onChange: (productId: string, text: string) => void;
};

/** One number box per product: a truck takes a hundred cylinders, which no stepper can count. */
export function LoadFields({ products, load, capacity, error, onChange }: LoadFieldsProps) {
  const labelId = useId();
  const total = typedCylinders(load);
  const kinds = typedProducts(load);
  return (
    <fieldset data-invalid={error ? 'true' : undefined} tabIndex={error ? -1 : undefined}>
      <legend id={labelId} className="mb-1 text-lg font-bold">
        ¿Cuántos balones llenos llevas?
      </legend>
      <p className="mb-3 text-muted-foreground">
        Hasta {MAX_LOAD_PRODUCTS} productos. Deja en blanco lo que no llevas.
      </p>
      <ul className="flex max-w-md flex-col gap-3">
        {products.map((product) => {
          const id = `${labelId}-${product.id}`;
          return (
            <li key={product.id} className="flex items-center justify-between gap-4">
              <label htmlFor={id} className="min-w-0 text-lg font-semibold wrap-anywhere">
                {product.name} · {product.brand}
              </label>
              <input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                maxLength={3}
                value={load[product.id] ?? ''}
                aria-invalid={error ? true : undefined}
                onChange={(event) => onChange(product.id, event.target.value)}
                className="h-14 w-24 shrink-0 rounded-lg border-2 border-foreground bg-card px-3 text-center font-heading text-2xl font-extrabold tabular-nums outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="mt-4 font-bold tabular-nums">
        {total} {total === 1 ? 'balón' : 'balones'} de {kinds}{' '}
        {kinds === 1 ? 'producto' : 'productos'}
        {capacity !== null && ` · el vehículo lleva hasta ${capacity}`}
      </p>
      {error && <FieldError id={`${labelId}-error`}>{error}</FieldError>}
    </fieldset>
  );
}
