import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Order } from '../../domain/orders/order';
import type { Load, Shift } from '../../domain/shifts/shift';
import { armSound, signalAttention } from '../../lib/attention';
import type { AsyncResource } from '../../lib/use-async-resource';
import { afterDeliveryNotice } from '../orders/delivery-notice';
import {
  ASSIGNED_TEXT,
  arrivedOrdersText,
  arrivedShiftsText,
  type InHand,
  isAssignedNews,
  isOfferNews,
  isOrderNews,
  isShiftNews,
  isStatusNews,
  spotNews,
  stillNews,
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

/** One notice on screen per kind: the next one takes its place instead of piling up. */
const TOAST_ID = { orders: 'news-orders', shifts: 'news-shifts', assigned: 'news-assigned' };

interface ArrivalsOptions<T> {
  resource: AsyncResource<T[]>;
  distributorId: string | null;
  isNews: (item: T) => boolean;
  /** What the notice says; null when the screen already says it another way. */
  text: ((count: number) => string) | null;
  toastId: string;
  /** When the text may show; by default at once (the sound never waits). */
  when?: (tell: () => void) => void;
}

const atOnce = (tell: () => void) => tell();

function useArrivals<T extends { id: string }>(options: ArrivalsOptions<T>): void {
  const { resource, distributorId, isNews, text, toastId, when = atOnce } = options;
  // The list as the screen has it now, and the news not told yet: a held notice counts on them.
  const latest = useRef<{ items: readonly T[]; isNews: (item: T) => boolean }>({
    items: [],
    isNews,
  });
  const held = useRef(new Set<string>());
  useEffect(() => {
    if (resource.status === 'ready') latest.current = { items: resource.data, isNews };
  });
  const tell = useCallback(() => {
    if (!text) return;
    const count = stillNews(held.current, latest.current.items, latest.current.isNews);
    held.current = new Set();
    if (count > 0) toast(text(count), { id: toastId });
  }, [text, toastId]);
  useConfirmedAnswers<T[], ReadonlySet<string>>(resource, distributorId, (before, items) => {
    const { seen, ids } = spotNews(before, items, isNews);
    if (ids.length > 0) {
      signalAttention();
      latest.current = { items, isNews };
      ids.forEach((id) => held.current.add(id));
      when(tell);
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
    isNews: (order) => isOfferNews(order, uid, { canAccept, approvedLoad }),
    text: arrivedOrdersText,
    toastId: TOAST_ID.orders,
    // The receipt of the order just delivered stays: the new card is on the list already.
    when: afterDeliveryNotice,
  });
}

/**
 * The driver out on a shift: an order the office put in its hands. The order does not say who
 * gave it, so the screen tells with the returned function which one the driver is accepting
 * itself (before the write: the list may answer first), or null when it turned out taken.
 */
export function useAssignedOrderNotice(
  carried: AsyncResource<Order[]>,
  distributorId: string,
): (orderId: string | null) => void {
  const acceptedId = useRef<string | null>(null);
  useConfirmedAnswers<Order[], InHand>(carried, distributorId, (before, [order]) => {
    const now = { orderId: order?.id ?? null };
    if (isAssignedNews(before, now, acceptedId.current)) {
      signalAttention();
      toast(ASSIGNED_TEXT, { id: TOAST_ID.assigned });
    }
    // Once in hand it is settled: if it leaves and the office gives it back, that is news.
    if (order) acceptedId.current = null;
    return now;
  });
  return useCallback((orderId) => {
    acceptedId.current = orderId;
  }, []);
}

/** The order the office took from the driver: its screen already says it, so no toast. */
export function useLostOrderNotice(lostOrderId: string | null): void {
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (lostOrderId === null || told.current === lostOrderId) return;
    told.current = lostOrderId;
    signalAttention();
  }, [lostOrderId]);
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
    toastId: TOAST_ID.orders,
  });
  useArrivals({
    resource: shifts,
    distributorId,
    isNews: (shift) => isShiftNews(shift, uid),
    text: arrivedShiftsText,
    toastId: TOAST_ID.shifts,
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
