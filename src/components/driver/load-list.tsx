import type { Product } from '@/domain/catalog/product';
import { loadLines } from '@/domain/shifts/load';
import type { Load } from '@/domain/shifts/shift';

/** The cylinders of a load, one line per product; a product the catalogue lost shows its slot. */
export function LoadList({
  load,
  products,
  label,
}: {
  load: Load;
  products: readonly Product[] | null;
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-col divide-y-2 divide-border">
      {loadLines(load).map(({ productId, quantity }) => {
        const product = products?.find((candidate) => candidate.id === productId);
        return (
          <li key={productId} className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
            <span className="font-semibold wrap-anywhere">
              {product ? `${product.name} · ${product.brand}` : `Producto ${productId}`}
            </span>
            <span className="font-heading text-xl font-extrabold tabular-nums">{quantity}</span>
          </li>
        );
      })}
    </ul>
  );
}
