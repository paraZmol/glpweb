// The order data of one account (PLAN 4.3), shared by delete-account.mjs and export-account.mjs.
//
// What counts as the person's data:
//   - A customer: the orders it placed (`customerUid`), with their log (`history`), the contact
//     of each (`orderContacts/{orderId}`: name, phone, address, reference and pin, apart from the
//     order since 2026-11-22) and its `liveOrders/{uid}` pointer in each distributor. The order
//     itself carries only the zone of the address (a cell of about a kilometre); every note,
//     also that of a cancellation, is in the log and may name the person.
//   - Staff (owner, dispatcher, driver): the log entries it wrote (`byUid`). They carry its uid,
//     role, the status change, the time and, sometimes, a note. The order itself belongs to its
//     customer and to the distributor, so a former employee gets no order, and with it no other
//     customer's name, phone or address. The orders only name staff by uid (`driverUid`,
//     `createdBy`, `byUid`): codes, like `authorUid` in the stock log, and never names.
//
// Queries (collection group, each needs its field override in firebase/firestore.indexes.json):
//   orders.customerUid == uid        history.byUid == uid
// The contacts are read by the id of their order: no query.
import { allDocuments } from './admin-common.mjs';

export const DELETED_ACCOUNT_NAME = 'Cuenta eliminada';

/** The orders an account placed as a customer, in any distributor. */
export function ordersOfCustomer(db, uid) {
  return allDocuments(db.collectionGroup('orders').where('customerUid', '==', uid));
}

/** The log entries an account wrote as staff (those it wrote as a customer travel with its orders). */
export async function staffEntriesOf(db, uid) {
  const entries = await allDocuments(db.collectionGroup('history').where('byUid', '==', uid));
  return entries.filter(
    (entry) =>
      entry.ref.parent.parent?.parent?.id === 'orders' && entry.data().byRole !== 'customer',
  );
}

export const distributorIdOf = (orderDoc) => orderDoc.ref.parent.parent.id;

/** The contact of an order: same id, in `orderContacts` of its distributor. */
export const contactRefOf = (db, orderDoc) =>
  db.doc(`distributors/${distributorIdOf(orderDoc)}/orderContacts/${orderDoc.id}`);

/**
 * What to write to clear one customer's orders: the contact of each order is deleted (name,
 * phone, address, reference and pin; the order keeps its zone of about a kilometre), and every
 * note in their logs is removed (also a staff member's: any note may name the customer; privacy
 * §6 promises notes go). Notes live only in the logs. Its `liveOrders` pointers are deleted.
 */
export async function planCustomerOrders(db, uid, orders) {
  const updates = [];
  const deletes = [];
  let contactsDeleted = 0;
  for (const distributorId of new Set(orders.map(distributorIdOf))) {
    const live = db.doc(`distributors/${distributorId}/liveOrders/${uid}`);
    if ((await live.get()).exists) deletes.push(live);
  }
  const liveOrders = [...deletes];
  for (const order of orders) {
    const contact = contactRefOf(db, order);
    if ((await contact.get()).exists) {
      deletes.push(contact);
      contactsDeleted += 1;
    }
    const log = await order.ref.collection('history').get();
    for (const entry of log.docs) {
      if ((entry.data().note ?? null) !== null) {
        updates.push({ ref: entry.ref, data: { note: null } });
      }
    }
  }
  return { updates, deletes, liveOrders, contactsDeleted };
}

/** An order with its contact and its log, for the export of the customer it belongs to. */
export function exportedOrders(db, orders) {
  return Promise.all(
    orders.map(async (order) => {
      const [log, contact] = await Promise.all([
        order.ref.collection('history').orderBy('at').get(),
        contactRefOf(db, order).get(),
      ]);
      return {
        path: order.ref.path,
        ...order.data(),
        contact: contact.exists ? { path: contact.ref.path, ...contact.data() } : null,
        history: log.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
      };
    }),
  );
}
