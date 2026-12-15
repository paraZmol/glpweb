import type { Product } from '../../domain/catalog/product';
import { loadLines, plantShortfall } from '../../domain/shifts/load';
import type { Load } from '../../domain/shifts/shift';
import type { PlantStock } from '../../domain/stock/plant-stock';

// What the central sees before letting a shift out (PLAN 5.2): each product of the load against
// the full cylinders the plant holds. The repository checks it again when approving.

export interface ApprovalLine {
  productId: string;
  /** "Balón 10 kg · Marca Uno", or the slot when the product left the catalogue. */
  label: string;
  /** What the shift asks for (or what the office counted, once it changed it). */
  quantity: number;
  /** Full cylinders at the plant now. */
  plantFull: number;
  /** True when the plant does not hold the quantity. */
  isShort: boolean;
}

export const productLabel = (product: Product | undefined, fallback: string): string =>
  product ? `${product.name} · ${product.brand}` : fallback;

/** The load as lines with the plant's stock beside them; short ones are flagged. */
export function approvalLines(
  load: Load,
  products: readonly Product[],
  stock: readonly PlantStock[],
): ApprovalLine[] {
  const plantFull = Object.fromEntries(stock.map((entry) => [entry.productId, entry.full]));
  const short = new Set(plantShortfall(load, plantFull));
  return loadLines(load).map(({ productId, quantity }) => ({
    productId,
    label: productLabel(
      products.find((product) => product.id === productId),
      productId,
    ),
    quantity,
    plantFull: plantFull[productId] ?? 0,
    isShort: short.has(productId),
  }));
}
