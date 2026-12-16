import type { Product } from '../../domain/catalog/product';
import { SALE_MODES, type SaleMode } from '../../domain/catalog/sale-mode';
import { MAX_ORDER_LINES } from '../../domain/orders/constants';
import {
  cylinderCount,
  type LineRequest,
  lineKey,
  lineRequestsIssue,
  type OrderLine,
} from '../../domain/orders/lines';
import { freezeLines } from '../../domain/orders/pricer';
import {
  type LeftOutCause,
  linesLeftOut,
  promotionPricer,
} from '../../domain/orders/promotion-pricer';
import { type OrderTotals, orderTotals } from '../../domain/orders/totals';
import type { Promotion } from '../../domain/pricing/promotion';

// What the customer has chosen so far: product, way of buying and how many. It is never personal,
// so it may travel in the address (`?c=`) and survive a sign-in or a reload without storage.

export type Cart = readonly LineRequest[];

const ENTRY_SEPARATOR = '.';
const FIELD_SEPARATOR = '-';
const FIELD_COUNT = 3;
const MAX_QUANTITY = 99;

/** The cart as text for the address: `p00-refill-2.p01-full-1`. */
export function cartToParam(cart: Cart): string {
  return cart
    .map((line) => [line.productId, line.saleMode, line.quantity].join(FIELD_SEPARATOR))
    .join(ENTRY_SEPARATOR);
}

function isSaleMode(value: string | undefined): value is SaleMode {
  return (SALE_MODES as readonly (string | undefined)[]).includes(value);
}

function parseEntry(entry: string): LineRequest | null {
  const fields = entry.split(FIELD_SEPARATOR);
  const [productId, saleMode, amount] = fields;
  const quantity = Number(amount);
  const isValid =
    fields.length === FIELD_COUNT &&
    productId !== undefined &&
    isSaleMode(saleMode) &&
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    quantity <= MAX_QUANTITY;
  return isValid ? { productId, saleMode, quantity } : null;
}

/**
 * The cart an address names. The text is distrusted like any outside value: whatever is not a
 * product the distributor sells that way, or repeats a line, or exceeds the lines of an order is
 * left out, so a stale or edited address never breaks the form.
 */
export function cartFromParam(value: string | null, products: readonly Product[]): LineRequest[] {
  if (!value) return [];
  const kept = new Map<string, LineRequest>();
  for (const entry of value.split(ENTRY_SEPARATOR)) {
    const line = parseEntry(entry);
    const issue = line && lineRequestsIssue([line], products, MAX_QUANTITY);
    if (line && issue === null && !kept.has(lineKey(line)) && kept.size < MAX_ORDER_LINES) {
      kept.set(lineKey(line), line);
    }
  }
  return [...kept.values()];
}

export function quantityOf(cart: Cart, productId: string, saleMode: SaleMode): number {
  return cart.find((line) => lineKey(line) === lineKey({ productId, saleMode }))?.quantity ?? 0;
}

/** Lines stay where they were: a quantity that changes must not make the list jump. */
function keepOrder(before: Cart, after: readonly LineRequest[]): LineRequest[] {
  const position = (line: LineRequest) => {
    const index = before.findIndex((old) => lineKey(old) === lineKey(line));
    return index === -1 ? before.length : index;
  };
  return [...after].sort((a, b) => position(a) - position(b));
}

/** The cart with that line set to `quantity` (zero removes it); unchanged when it cannot grow. */
export function withQuantity(
  cart: Cart,
  line: Pick<LineRequest, 'productId' | 'saleMode'>,
  quantity: number,
  maxCylinders: number,
): LineRequest[] {
  const others = cart.filter((current) => lineKey(current) !== lineKey(line));
  const next = quantity > 0 ? [...others, { ...line, quantity }] : others;
  const grows = cylinderCount(next) > cylinderCount(cart);
  const isRefused = grows && (cylinderCount(next) > maxCylinders || next.length > MAX_ORDER_LINES);
  return isRefused ? [...cart] : keepOrder(cart, next);
}

export interface CartPricing {
  /** The lines as the order would freeze them: a promotion may split one (PLAN 3.5). */
  lines: OrderLine[];
  totals: OrderTotals;
  /**
   * The lines (`lineKey`) at list price because more offers apply than one order takes: the ones
   * that save the least were left out. Empty otherwise.
   */
  leftOut: ReadonlyMap<string, LeftOutCause>;
}

/**
 * What the cart costs with the promotions in force at `at` applied, as the order would freeze it
 * (PLAN 4.2, user 2026-12-13), or null while it is empty or has something unsellable.
 */
export function priceCart(
  cart: Cart,
  products: readonly Product[],
  maxCylinders: number,
  promotions: readonly Promotion[] = [],
  at: Date = new Date(),
): CartPricing | null {
  if (lineRequestsIssue(cart, products, maxCylinders) !== null) return null;
  const lines = freezeLines({ lines: cart, products, at, pricer: promotionPricer(promotions) });
  const leftOut = linesLeftOut({ lines: cart, products, at }, promotions);
  return { lines, totals: orderTotals(lines), leftOut };
}

/**
 * Why the offer of that product would stay out of the order (null when it would not), with the
 * product as it is in the cart or, when it is not there yet, with one unit of it.
 */
export function offerLeftOutCause(
  cart: Cart,
  line: Pick<LineRequest, 'productId' | 'saleMode'>,
  products: readonly Product[],
  maxCylinders: number,
  promotions: readonly Promotion[],
  at: Date = new Date(),
): LeftOutCause | null {
  const isIn = quantityOf(cart, line.productId, line.saleMode) > 0;
  const tried = isIn ? cart : withQuantity(cart, line, 1, maxCylinders);
  return (
    priceCart(tried, products, maxCylinders, promotions, at)?.leftOut.get(lineKey(line)) ?? null
  );
}

/** What the cart costs, promotions applied, or null while it cannot be ordered (`priceCart`). */
export function cartTotalCents(
  cart: Cart,
  products: readonly Product[],
  maxCylinders: number,
  promotions: readonly Promotion[] = [],
  at: Date = new Date(),
): number | null {
  return priceCart(cart, products, maxCylinders, promotions, at)?.totals.totalCents ?? null;
}
