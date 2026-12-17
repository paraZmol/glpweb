import type { OrderContact } from '../../src/domain/orders/contact';
import type { OrderLine } from '../../src/domain/orders/lines';
import type { Order } from '../../src/domain/orders/order';

// Invented data of the order screens' unit tests: the repository is public.
export const ORDER_AT = new Date('2026-11-20T17:00:00Z');

export function lineOf(patch: Partial<OrderLine> = {}): OrderLine {
  return {
    productId: 'p00',
    saleMode: 'refill',
    quantity: 2,
    brand: 'Marca Uno',
    name: 'Balón 10 kg',
    weightKg: 10,
    listPriceCents: 4800,
    unitPriceCents: 4800,
    discountCents: 0,
    promotionId: null,
    promotionTitle: null,
    ...patch,
  };
}

export function orderOf(patch: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    status: 'pending',
    origin: 'app',
    customerUid: 'u1',
    zone: { lat: -12.04, lng: -77.04 },
    lines: [lineOf()],
    currency: 'PEN',
    totalCents: 9600,
    outsideCoverage: false,
    promisedMinutes: 25,
    driverUid: null,
    shiftId: null,
    createdBy: 'u1',
    createdAt: ORDER_AT,
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    ...patch,
  };
}

export const CONTACT: OrderContact = {
  orderId: 'o1',
  customerUid: 'u1',
  customerName: 'Z. Prueba',
  customerPhone: '900000001',
  address: {
    point: { lat: -12.0401, lng: -77.0402 },
    line: 'Calle Uno 123',
    reference: 'Portón verde',
  },
  createdAt: ORDER_AT,
  trackingKey: null,
};
