import type { Order } from '../../domain/orders/order';
import { isFinal } from '../../domain/orders/status';

/**
 * Whether there is nothing more to follow: the order does not exist or has reached a final
 * status (delivered, cancelled; the domain decides which). A live listener is billed per change,
 * so it stops here.
 */
export function isFollowingOver(order: Order | null): boolean {
  return order === null || isFinal(order.status);
}
