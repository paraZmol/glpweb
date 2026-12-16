import type { Product } from '@/domain/catalog/product';

/** "Balón 10 kg · Marca Uno"; a product the catalogue lost shows its slot. */
export function productLabel(products: readonly Product[] | null, productId: string): string {
  const product = products?.find((candidate) => candidate.id === productId);
  return product ? `${product.name} · ${product.brand}` : `Producto ${productId}`;
}
