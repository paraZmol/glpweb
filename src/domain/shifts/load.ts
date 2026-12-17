import { isProductSlot } from '../catalog/catalog';
import type { OrderLine } from '../orders/lines';
import { cylindersByProduct } from '../orders/lines';
import type { LoadLine, VehicleSnapshot } from '../vehicles/load';
import { loadFitsVehicle } from '../vehicles/load';
import { MAX_LOAD_PRODUCTS, MAX_LOAD_UNITS } from './constants';
import type { Load } from './shift';

export type LoadIssue =
  /** No cylinder at all. */
  | 'empty'
  | 'tooManyProducts'
  /** Not a product slot, or not a whole number from 1 to `MAX_LOAD_UNITS`. */
  | 'invalidLine'
  /** More cylinders than the vehicle carries (glp-domain §5). */
  | 'overCapacity';

/** The load as lines, by product id. */
export function loadLines(load: Load): LoadLine[] {
  return Object.entries(load)
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

/** The load as typed in a form: products left at zero are not part of it. */
export function tidyLoad(typed: Readonly<Record<string, number>>): Load {
  return Object.fromEntries(Object.entries(typed).filter(([, quantity]) => quantity !== 0));
}

const isLoadQuantity = (quantity: number) =>
  Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_LOAD_UNITS;

/**
 * What is wrong with a load for that vehicle, or null: at least one cylinder, at most
 * `MAX_LOAD_PRODUCTS` products, whole quantities from 1 to `MAX_LOAD_UNITS` of real product
 * slots, and no more cylinders than the copy of the vehicle carries. The rules hold the same.
 */
export function loadIssue(load: Load, vehicle: VehicleSnapshot): LoadIssue | null {
  const lines = loadLines(load);
  if (lines.length === 0) return 'empty';
  if (lines.length > MAX_LOAD_PRODUCTS) return 'tooManyProducts';
  if (lines.some((line) => !isProductSlot(line.productId) || !isLoadQuantity(line.quantity))) {
    return 'invalidLine';
  }
  return loadFitsVehicle(lines, vehicle) ? null : 'overCapacity';
}

/**
 * Full cylinders the driver still carries, by product: the approved load minus the lines of the
 * orders it delivered in this shift (glp-domain §2: computed, never stored). Never below zero.
 */
export function remainingLoad(
  approved: Load,
  delivered: readonly Pick<OrderLine, 'productId' | 'quantity'>[],
): Record<string, number> {
  return loadLeft(approved, Object.fromEntries(cylindersByProduct(delivered)));
}

/**
 * Full cylinders left of the approved load, by product, after `delivered` (a shift's counter,
 * `soldLoad`). Never below zero.
 */
export function loadLeft(approved: Load, delivered: Load): Record<string, number> {
  return Object.fromEntries(
    Object.entries(approved).map(([productId, quantity]) => [
      productId,
      Math.max(0, quantity - (delivered[productId] ?? 0)),
    ]),
  );
}

/** Products whose full cylinders at the plant do not cover the load. */
export function plantShortfall(load: Load, plantFull: Readonly<Record<string, number>>): string[] {
  return loadLines(load)
    .filter((line) => (plantFull[line.productId] ?? 0) < line.quantity)
    .map((line) => line.productId);
}
