/** Single source of Firestore and Realtime Database paths. See docs/PLAN.md §5.4. */
export const paths = {
  user: (uid: string) => `users/${uid}`,
  userAddresses: (uid: string) => `users/${uid}/addresses`,
  userAddress: (uid: string, slot: string) => `users/${uid}/addresses/${slot}`,
  userAcceptances: (uid: string) => `users/${uid}/acceptances`,
  userAcceptance: (uid: string, entryId: string) => `users/${uid}/acceptances/${entryId}`,
  platformAdmin: (uid: string) => `platformAdmins/${uid}`,
  slug: (slug: string) => `slugs/${slug}`,
  distributors: () => 'distributors',
  distributor: (d: string) => `distributors/${d}`,
  distributorControl: (d: string) => `distributors/${d}/private/control`,
  distributorPrivateSettings: (d: string) => `distributors/${d}/private/settings`,
  /** The text of the platform's note: the founder and platform admins only (PLAN 3.2). */
  distributorReview: (d: string) => `distributors/${d}/private/review`,
  members: (d: string) => `distributors/${d}/members`,
  member: (d: string, uid: string) => `distributors/${d}/members/${uid}`,
  invites: (d: string) => `distributors/${d}/invites`,
  /** `code` is the secret of the link: 20 letters and digits (`isInviteCode`). */
  invite: (d: string, code: string) => `distributors/${d}/invites/${code}`,
  helpers: (d: string) => `distributors/${d}/helpers`,
  /** `slot` is `h00` … `h29` (HELPER_SLOT_IDS in src/domain/staff/helper.ts). */
  helper: (d: string, slot: string) => `distributors/${d}/helpers/${slot}`,
  vehicles: (d: string) => `distributors/${d}/vehicles`,
  /** `slot` is `v00` … `v29` (VEHICLE_SLOT_IDS in src/domain/vehicles/vehicle.ts). */
  vehicle: (d: string, slot: string) => `distributors/${d}/vehicles/${slot}`,
  products: (d: string) => `distributors/${d}/products`,
  /** `slot` is `p00` … `p29` (PRODUCT_SLOT_IDS in src/domain/catalog/catalog.ts). */
  product: (d: string, slot: string) => `distributors/${d}/products/${slot}`,
  promotions: (d: string) => `distributors/${d}/promotions`,
  /** `slot` is `o00` … `o19` (PROMOTION_SLOT_IDS in src/domain/pricing/promotion.ts). */
  promotion: (d: string, slot: string) => `distributors/${d}/promotions/${slot}`,
  plantStock: (d: string) => `distributors/${d}/plantStock`,
  /** Same id as the product: `p00` … `p29`. */
  plantStockOf: (d: string, productId: string) => `distributors/${d}/plantStock/${productId}`,
  /** The history of the plant stock (PLAN 3.4): one line per change, never rewritten. */
  stockMovements: (d: string) => `distributors/${d}/stockMovements`,
  stockMovement: (d: string, id: string) => `distributors/${d}/stockMovements/${id}`,
  /** The book of customers (PLAN 4.9): one card per phone, the office's; a driver's point. */
  customers: (d: string) => `distributors/${d}/customers`,
  /** `phone` is the normalized phone (`customerIdOf` in src/domain/customers/customer-book.ts). */
  customer: (d: string, phone: string) => `distributors/${d}/customers/${phone}`,
  orders: (d: string) => `distributors/${d}/orders`,
  /** `id` is an automatic id (PLAN 4.3). */
  order: (d: string, id: string) => `distributors/${d}/orders/${id}`,
  /** The log of an order: one entry per change, never rewritten (PLAN 4.3). */
  orderHistory: (d: string, orderId: string) => `distributors/${d}/orders/${orderId}/history`,
  orderEntry: (d: string, orderId: string, entryId: string) =>
    `distributors/${d}/orders/${orderId}/history/${entryId}`,
  /**
   * Who receives an order and where, by the id of the order (PLAN §11, 2026-11-22): written with
   * it; a driver reads it only while the order is with it.
   */
  orderContacts: (d: string) => `distributors/${d}/orderContacts`,
  orderContact: (d: string, orderId: string) => `distributors/${d}/orderContacts/${orderId}`,
  /** The customer's latest app order there: one live order per customer (glp-domain §1). */
  liveOrder: (d: string, customerUid: string) => `distributors/${d}/liveOrders/${customerUid}`,
  /**
   * Accounts the distributor no longer serves from the app (PLAN 4.4, user 2026-12-05). The id is
   * the uid of the account; only the owner and the dispatcher read them.
   */
  blockedCustomers: (d: string) => `distributors/${d}/blockedCustomers`,
  blockedCustomer: (d: string, customerUid: string) =>
    `distributors/${d}/blockedCustomers/${customerUid}`,
  /**
   * The rating of a delivery, by the id of its order (user 2026-12-13): apart from the order, so a
   * driver never reads it. The customer who gave it, the owner and the dispatcher read it.
   */
  ratings: (d: string) => `distributors/${d}/ratings`,
  rating: (d: string, orderId: string) => `distributors/${d}/ratings/${orderId}`,
  shifts: (d: string) => `distributors/${d}/shifts`,
  /** `id` is an automatic id (PLAN 5.1). */
  shift: (d: string, id: string) => `distributors/${d}/shifts/${id}`,
  /** The driver's latest shift there: one open shift per driver (glp-domain §2). */
  driverShift: (d: string, driverUid: string) => `distributors/${d}/driverShifts/${driverUid}`,
  /** The helper's latest shift: one open shift per helper (PLAN 5.1). `helperId` is a slot. */
  helperShift: (d: string, helperId: string) => `distributors/${d}/helperShifts/${helperId}`,
  /** Arrival of the last settled shift of a vehicle (PLAN 5.1). `vehicleId` is a slot. */
  vehicleOdometer: (d: string, vehicleId: string) =>
    `distributors/${d}/vehicleOdometers/${vehicleId}`,
  /** The owner's settlement of a shift, by the id of the shift (PLAN 5.5). */
  shiftSettlements: (d: string) => `distributors/${d}/shiftSettlements`,
  shiftSettlement: (d: string, shiftId: string) => `distributors/${d}/shiftSettlements/${shiftId}`,
  /**
   * The operation of a closed day of the reports, without money (PLAN 8.1, §11 2026-12-16).
   * `day` is `AAAA-MM-DD` in Peru. The owner and the dispatcher read it.
   */
  dailyOps: (d: string) => `distributors/${d}/dailyOps`,
  dailyOp: (d: string, day: string) => `distributors/${d}/dailyOps/${day}`,
  /** The money of that day: the owner only (glp-domain §6.14). */
  dailySales: (d: string) => `distributors/${d}/dailySales`,
  dailySale: (d: string, day: string) => `distributors/${d}/dailySales/${day}`,
} as const;

/** Collection ids for collection-group queries. */
export const collectionGroups = {
  members: 'members',
  /** The account's own orders in every distributor (PLAN 10.2b-a: download my data). */
  orders: 'orders',
  /** `private/control`, `private/settings` and `private/review` of every distributor. */
  private: 'private',
} as const;

export const realtimePaths = {
  driverLocation: (d: string, driverUid: string) => `locations/${d}/${driverUid}`,
  distributorLocations: (d: string) => `locations/${d}`,
  orderTracking: (orderId: string) => `orderTracking/${orderId}`,
  staff: (d: string, uid: string) => `staff/${d}/${uid}`,
} as const;
