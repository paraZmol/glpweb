import { cylindersByProduct, type OrderLine } from '../../domain/orders/lines';
import type { Load } from '../../domain/shifts/shift';

export interface Shortage {
  name: string;
  /** Cylinders missing at least (the approved load, before what was already delivered). */
  missing: number;
}

/**
 * What the approved load of the shift surely lacks for the whole order. Only the approved load is
 * known here, not what the shift already delivered (that costs more reads), so this finds the
 * orders that can never fit; one that fits may still be refused by the server, which counts what
 * was delivered, and answers with its own message. Empty when it fits as far as we can tell.
 */
export function acceptShortage(
  lines: readonly OrderLine[],
  approvedLoad: Load | null | undefined,
): Shortage[] {
  const load = approvedLoad ?? {};
  const names = new Map(lines.map((line) => [line.productId, line.name]));
  return [...cylindersByProduct(lines)]
    .map(([productId, needed]) => ({
      name: names.get(productId) ?? productId,
      missing: needed - (load[productId] ?? 0),
    }))
    .filter((short) => short.missing > 0);
}

/** "Te faltan 2 balones de Balón 10 kg" (the first product that falls short, in plain words). */
export function shortageMessage(shortages: readonly Shortage[]): string | null {
  const [first] = shortages;
  if (!first) return null;
  const more = shortages.length > 1 ? ' y de otros productos' : '';
  const unit = first.missing === 1 ? 'balón' : 'balones';
  return `Te faltan ${first.missing} ${unit} de ${first.name}${more}: tu carga no alcanza para todo el pedido.`;
}
