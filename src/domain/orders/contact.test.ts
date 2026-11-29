import { describe, expect, it } from 'vitest';
import { haversineKm } from '../geo/distance';
import { distanceToZoneKm, readsContact, ZONE_DEGREES, zoneOf } from './contact';
import { ORDER_STATUSES, type OrderStatus, WITH_DRIVER } from './status';

describe('zoneOf', () => {
  it('gives the centre of the hundredth-of-a-degree cell the point falls in', () => {
    expect(zoneOf({ lat: -12.0551, lng: -77.0428 })).toEqual({ lat: -12.055, lng: -77.045 });
    expect(zoneOf({ lat: 12.0551, lng: 77.0428 })).toEqual({ lat: 12.055, lng: 77.045 });
  });

  it('puts every point of a cell in the same zone', () => {
    const middle = zoneOf({ lat: -12.0555, lng: -77.0455 });
    expect(zoneOf({ lat: -12.0501, lng: -77.0401 })).toEqual(middle);
    expect(zoneOf({ lat: -12.0599, lng: -77.0499 })).toEqual(middle);
  });

  it('never lies more than half a cell away on each axis (under a kilometre in Lima)', () => {
    for (const point of [
      { lat: -12.0464, lng: -77.0428 },
      { lat: -12.0, lng: -77.0 },
      { lat: -12.009999, lng: -76.990001 },
      { lat: 0.004, lng: -0.004 },
    ]) {
      const zone = zoneOf(point);
      expect(Math.abs(zone.lat - point.lat)).toBeLessThanOrEqual(ZONE_DEGREES / 2 + 1e-9);
      expect(Math.abs(zone.lng - point.lng)).toBeLessThanOrEqual(ZONE_DEGREES / 2 + 1e-9);
      expect(haversineKm(zone, point)).toBeLessThan(0.8);
    }
  });

  it('hides the pin: two homes a few metres apart get the same zone', () => {
    expect(zoneOf({ lat: -12.0531, lng: -77.0412 })).toEqual(
      zoneOf({ lat: -12.0538, lng: -77.0419 }),
    );
  });
});

describe('distanceToZoneKm', () => {
  it('is the distance to the centre of the zone', () => {
    const plant = { lat: -12.0464, lng: -77.0428 };
    const zone = zoneOf({ lat: -12.055, lng: -77.0428 });
    expect(distanceToZoneKm(plant, zone)).toBeCloseTo(haversineKm(plant, zone), 9);
  });
});

describe('readsContact', () => {
  const order = (status: OrderStatus, driverUid: string | null = 'drv') => ({
    customerUid: 'cus',
    driverUid,
    status,
  });

  it('lets its customer and the office read it in every status', () => {
    for (const status of ORDER_STATUSES) {
      expect(readsContact(order(status), { uid: 'cus', role: 'customer' })).toBe(true);
      expect(readsContact(order(status), { uid: 'own', role: 'owner' })).toBe(true);
      expect(readsContact(order(status), { uid: 'dis', role: 'dispatcher' })).toBe(true);
    }
  });

  it('lets a driver read it only while the order is with it', () => {
    for (const status of ORDER_STATUSES) {
      const withIt = (WITH_DRIVER as readonly OrderStatus[]).includes(status);
      expect(readsContact(order(status), { uid: 'drv', role: 'driver' })).toBe(withIt);
    }
  });

  it('refuses another driver, and any driver while the order is pending', () => {
    expect(readsContact(order('assigned'), { uid: 'other', role: 'driver' })).toBe(false);
    expect(readsContact(order('pending', null), { uid: 'drv', role: 'driver' })).toBe(false);
  });

  it('refuses another customer, and any customer of a phone order', () => {
    expect(readsContact(order('pending'), { uid: 'else', role: 'customer' })).toBe(false);
    const phone = { customerUid: null, driverUid: null, status: 'pending' as const };
    expect(readsContact(phone, { uid: 'else', role: 'customer' })).toBe(false);
  });
});
