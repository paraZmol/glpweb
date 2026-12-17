import type { OrderTracking } from '../domain/tracking/order-tracking';
import { isTrackingKey } from '../domain/tracking/position';
import { FieldReader, type Parser, readOnlyConverter } from './converters';

// The keys of the live positions (PLAN 6.1, §11 2026-12-16), apart from converters.ts so that
// screens that never show a position do not carry them (route-weight).

/** `trackingKeys/current` (PLAN 6.1): the key of the live positions of a distributor. */
export interface LocationsKey {
  key: string;
  rotatedAt: Date;
  rotatedBy: string;
}

export const parseLocationsKey: Parser<LocationsKey> = (_id, path, data) => {
  const read = new FieldReader(path, data);
  const key = read.text('key');
  if (!isTrackingKey(key)) read.fail('key', 'a key of 20 letters and digits');
  return { key, rotatedAt: read.date('rotatedAt'), rotatedBy: read.text('rotatedBy') };
};

/** `orderTracking/{orderId}` (PLAN 6.1, §11 2026-12-16): the key of one order's tracking. */
export const parseOrderTracking: Parser<OrderTracking> = (orderId, path, data) => {
  const read = new FieldReader(path, data);
  const key = read.text('key');
  if (!isTrackingKey(key)) read.fail('key', 'a key of 20 letters and digits');
  return {
    orderId,
    key,
    driverUid: read.text('driverUid'),
    customerUid: read.text('customerUid'),
    startedAt: read.date('startedAt'),
  };
};

export const locationsKeyConverter = readOnlyConverter(parseLocationsKey);
export const orderTrackingConverter = readOnlyConverter(parseOrderTracking);
