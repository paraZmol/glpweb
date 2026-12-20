import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Order } from '../../domain/orders/order';
import type { Load, Shift } from '../../domain/shifts/shift';
import { armSound, signalAttention } from '../../lib/attention';
import type { AsyncResource } from '../../lib/use-async-resource';
import { acceptShortage } from '../orders/accept-shortage';
import {
  arrivedOrdersText,
  arrivedShiftsText,
  isOrderNews,
  isShiftNews,
  isStatusNews,
  spotNews,
} from './news';

// Sound and vibration of the live screens (PLAN 7.4). They listen to nothing: each hook takes the
// live resource its screen already has and looks only at what the server confirmed.

/**
 * Runs `step` with each answer of `resource` the server confirmed and with what the step before
 * returned (null for the first one of a `key`). A copy of the local cache is skipped: it may be
 * old, and what the server adds right after it is not news to somebody who just opened the app.
 */
function useConfirmedAnswers<T, Memory>(
  resource: AsyncResource<T>,
  key: string | null,
  step: (before: Memory | null, data: T) => Memory,
): void {
  const memory = useRef<{ key: string; value: Memory } | null>(null);
  const latestStep = useRef(step);
  const confirmed =
    resource.status === 'ready' && resource.isFromCache !== true ? resource.data : undefined;
  useEffect(armSound, []);
  useEffect(() => {
    latestStep.current = step;
  });
  useEffect(() => {
    if (key === null || confirmed === undefined) return;
    const before = memory.current?.key === key ? memory.current.value : null;
    memory.current = { key, value: latestStep.current(before, confirmed) };
  }, [key, confirmed]);
}

interface ArrivalsOptions<T> {
  resource: AsyncResource<T[]>;
  distributorId: string | null;
  isNews: (item: T) => boolean;
  /** What the notice says; null when the screen already says it another way. */
  text: ((count: number) => string) | null;
}

function useArrivals<T extends { id: string }>(options: ArrivalsOptions<T>): void {
  const { resource, distributorId, isNews, text } = options;
  useConfirmedAnswers<T[], ReadonlySet<string>>(resource, distributorId, (before, items) => {
    const { seen, count } = spotNews(before, items, isNews);
    if (count > 0) {
      signalAttention();
      if (text) toast(text(count));
    }
    return seen;
  });
}

/** The driver with nothing in hand: an order its load can cover. */
export function usePendingOrderNotice(options: {
  distributorId: string;
  uid: string;
  orders: AsyncResource<Order[]>;
  canAccept: boolean;
  approvedLoad: Load | null;
}): void {
  const { distributorId, uid, orders, canAccept, approvedLoad } = options;
  useArrivals({
    resource: orders,
    distributorId,
    isNews: (order) =>
      canAccept &&
      isOrderNews(order, uid) &&
      acceptShortage(order.lines, approvedLoad).length === 0,
    text: arrivedOrdersText,
  });
}

/** The owner and the dispatcher: an order nobody has, and a departure to approve. */
export function useOfficeNotices(options: {
  distributorId: string | null;
  uid: string;
  orders: AsyncResource<Order[]>;
  shifts: AsyncResource<Shift[]>;
  /** The board is saying it itself ("Hay 1 pedido nuevo."): sound, but no second text. */
  isOrderTextShown?: boolean;
}): void {
  const { distributorId, uid, orders, shifts, isOrderTextShown = false } = options;
  useArrivals({
    resource: orders,
    distributorId,
    isNews: (order) => isOrderNews(order, uid),
    text: isOrderTextShown ? null : arrivedOrdersText,
  });
  useArrivals({
    resource: shifts,
    distributorId,
    isNews: (shift) => isShiftNews(shift, uid),
    text: arrivedShiftsText,
  });
}

/** The customer following an order: its headline already changes on the screen, so no toast. */
export function useOrderStatusNotice(
  order: AsyncResource<Order | null>,
  key: string | null,
  uid: string,
): void {
  useConfirmedAnswers<Order | null, Order | null>(order, key, (before, after) => {
    if (isStatusNews(before, after, uid)) signalAttention();
    return after;
  });
}
