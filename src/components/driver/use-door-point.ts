import { useEffect, useRef, useState } from 'react';
import type { CustomerCard } from '@/domain/customers/customer-book';
import {
  DOOR_POINT_WAIT_SECONDS,
  DoorPointError,
  doorPointReadyAt,
  doorReadingQuality,
} from '@/domain/customers/door-point';
import type { GeoPoint } from '@/domain/geo/distance';
import type { Order } from '@/domain/orders/order';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { OfflineError } from '@/domain/tenancy/errors';
import { saveDoorPointAt } from '@/features/customers/book-actions';
import { DOOR_COPY, describeDoorPointError } from '@/features/customers/book-messages';
import { tellDoorPointNote } from '@/features/orders/delivery-notice';
import { formatTime } from '@/lib/format-date';
import { type GeoReading, requestCurrentReading } from '@/lib/geolocation';
import { useAsyncAction } from '@/lib/use-async-action';
import { useSecondsUntil } from '@/lib/use-seconds-until';

export type DoorPointInput = {
  distributorId: string;
  order: Order;
  driverUid: string;
  isWritable: boolean;
  contactPhone: string;
  card: Pick<CustomerCard, 'pointAt'>;
  /** The point is on the server: the screen reads the card again ("Cómo llegar al punto…"). */
  onSaved?: () => void;
};

/** What went wrong, and whether it is only a wait (said as a warning, not as an error). */
export type DoorProblem = { text: string; isWait: boolean };

const metersOf = (reading: GeoReading) => Math.round(reading.accuracyMeters ?? 0);
const failure = (text: string): DoorProblem => ({ text, isWait: false });
const isDeviceOnline = () => typeof navigator === 'undefined' || navigator.onLine;

/**
 * "Estoy en la puerta" (PLAN 4.9): one reading of the GPS, judged by its accuracy (PLAN §11
 * 2026-12-22): a good one is saved, a doubtful one waits for "Guardar igual", a wide one is not
 * saved. Leaving the screen while the GPS searches saves nothing, and says so.
 */
export function useDoorPoint(input: DoorPointInput) {
  // The newest point this screen knows of: the one it saved, or the one the server said was saved
  // meanwhile (another tab). The card is not read again; the wait counts from it.
  const [lastPointAt, setLastPointAt] = useState<Date | null>(null);
  const [isSaved, setSaved] = useState(false);
  const [problem, setProblem] = useState<DoorProblem | null>(null);
  const [doubtful, setDoubtful] = useState<GeoReading | null>(null);
  const { isRunning, run } = useAsyncAction();
  const isLocatingRef = useRef(false);
  const isGoneRef = useRef(false);
  const pointAt = lastPointAt ?? input.card.pointAt;
  const waitLeft = useSecondsUntil(doorPointReadyAt(pointAt), DOOR_POINT_WAIT_SECONDS);

  useEffect(() => {
    isGoneRef.current = false;
    return () => {
      isGoneRef.current = true;
      // Leaving is often "Entregado": the note rides on its receipt, one notice (one in sight).
      if (isLocatingRef.current) tellDoorPointNote(DOOR_COPY.leftWhileLocating);
    };
  }, []);

  const failed = (error: unknown, wasOnline: boolean) => {
    setSaved(false);
    // The write left with signal and no answer came back: it may be on the server.
    if (error instanceof OfflineError && wasOnline) return setProblem(failure(DOOR_COPY.unknown));
    const refusal = error instanceof DoorPointError ? error : null;
    const fresher = refusal?.lastPointAt ?? null;
    if (fresher) setLastPointAt(fresher);
    const nextAt = doorPointReadyAt(fresher ?? pointAt);
    const readyAt = nextAt ? formatTime(nextAt, DEFAULT_TIMEZONE) : undefined;
    // Too soon is no failure: the point is there, the button counts down to the next one.
    setProblem({
      text: describeDoorPointError(error, readyAt),
      isWait: refusal?.reason === 'tooSoon',
    });
  };

  const save = async (point: GeoPoint) => {
    const wasOnline = isDeviceOnline();
    try {
      await saveDoorPointAt(input.distributorId, {
        driverUid: input.driverUid,
        // Only the driver's screen shows this button; the rules check the role again.
        role: 'driver',
        writable: input.isWritable,
        carried: { order: input.order, contactPhone: input.contactPhone },
        phone: input.contactPhone,
        point,
        card: { pointAt },
        now: new Date(),
      });
      setLastPointAt(new Date());
      setSaved(true);
      input.onSaved?.();
    } catch (error) {
      failed(error, wasOnline);
    }
  };

  const locate = async () => {
    isLocatingRef.current = true;
    try {
      return await requestCurrentReading();
    } finally {
      isLocatingRef.current = false;
    }
  };

  const take = () =>
    void run(async () => {
      setProblem(null);
      setDoubtful(null);
      try {
        const reading = await locate();
        if (isGoneRef.current) return;
        const quality = doorReadingQuality(reading.accuracyMeters);
        if (quality === 'good') return await save(reading.point);
        if (quality === 'doubtful') return setDoubtful(reading);
        setProblem(failure(DOOR_COPY.tooWide(metersOf(reading))));
      } catch (error) {
        failed(error, isDeviceOnline());
      }
    });

  const saveAnyway = () => {
    if (!doubtful) return;
    const { point } = doubtful;
    setDoubtful(null);
    void run(() => save(point));
  };

  const doubtfulMeters = doubtful ? metersOf(doubtful) : null;
  const dismiss = () => setDoubtful(null);
  return { isSaved, problem, isRunning, waitLeft, doubtfulMeters, take, saveAnyway, dismiss };
}
