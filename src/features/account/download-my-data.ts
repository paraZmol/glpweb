import {
  type DriverRecords,
  distributorIdOfPath,
  readAccountBasics,
  readDriverRecords,
  readDriverShiftPointers,
  readFoundedDistributor,
  readLiveOrders,
  readMyOrders,
  readOrderDetails,
  readSignInAccount,
  readStockAdjustments,
} from '../../data/account-export-repo';
import { EXPORT_ORDER_LIMIT, EXPORT_STAFF_RECORD_LIMIT } from '../../domain/account/constants';
import {
  type AccountExportSource,
  buildAccountExport,
  capOrders,
  exportFileName,
  keepMostRecentRecords,
  ownedDistributorIdsOf,
  serializeAccountExport,
  staffReachOf,
  type StoredRecord,
  truncationNotices,
} from '../../domain/account/data-export';

// "Download my data" (PLAN 10.2b-a): everything the signed-in account may read about itself, put
// together in its own browser. Nothing goes to any server but the reads; the screen saves the
// file on the device (`useDownloadMyData`).

/** The file to save, and what it says about lists cut at their cap. */
export interface MyDataFile {
  fileName: string;
  /** Indented JSON (UTF-8). */
  content: string;
  /** Empty when nothing was cut. */
  notices: string[];
}

type StaffSide = Pick<
  AccountExportSource,
  'shifts' | 'shiftSettlements' | 'stockAdjustments' | 'driverShiftPointers'
>;

/** One more than the cap: if it comes, the file says there were more. */
const READ_PAST = 1;

/** Its work as staff, where its current role lets it read that work (`staffReachOf`). */
async function readStaffSide(
  uid: string,
  memberships: readonly StoredRecord[],
): Promise<StaffSide> {
  const places = memberships.map((member) => ({
    d: distributorIdOfPath(member.path),
    reach: staffReachOf(member.data),
  }));
  const max = EXPORT_STAFF_RECORD_LIMIT + READ_PAST;
  const [pointers, driven, adjusted] = await Promise.all([
    readDriverShiftPointers(
      uid,
      places.map((place) => place.d),
    ),
    Promise.all(places.filter((p) => p.reach.shifts).map((p) => readDriverRecords(p.d, uid, max))),
    Promise.all(
      places
        .filter((p) => p.reach.stockAdjustments)
        .map((p) => readStockAdjustments(p.d, uid, max)),
    ),
  ]);
  const all = (key: keyof DriverRecords) => driven.flatMap((records) => records[key]);
  return {
    driverShiftPointers: pointers,
    shifts: keepMostRecentRecords(all('shifts'), 'createdAt', EXPORT_STAFF_RECORD_LIMIT),
    shiftSettlements: keepMostRecentRecords(
      all('settlements'),
      'settledAt',
      EXPORT_STAFF_RECORD_LIMIT,
    ),
    stockAdjustments: keepMostRecentRecords(
      adjusted.flat(),
      'createdAt',
      EXPORT_STAFF_RECORD_LIMIT,
    ),
  };
}

/**
 * Reads the account's data and builds its file, named by the day of `now` in Peru. Fails with
 * `OfflineError` without a connection. Cost (see each read in src/data/account-export-repo.ts):
 * about 5–7N + 10 reads for N orders as a customer: per order the order, its log (3–5 entries,
 * +1 by the rules), its rating if delivered (+1 by the rules when not rated) and its share of
 * the contacts (1 each, at least 1 per 30). For staff, per membership: its `driverShifts`
 * pointer (1), and where its role reaches them the shifts, the settlements and the adjustments
 * (1 per document and +1 by the rules per page of 50; an empty list still costs 2), so up to 7
 * with nothing to bring. With the cap of 2 000 orders: up to about 14 000 reads, which is why a
 * download goes once a day per device (`runMyDataDownload`).
 */
export async function prepareMyDataFile(uid: string, now: Date): Promise<MyDataFile> {
  const basics = await readAccountBasics(uid);
  const founded = await Promise.all(
    ownedDistributorIdsOf(basics.profile).map((d) => readFoundedDistributor(d, uid)),
  );
  const orders = capOrders(await readMyOrders(uid, EXPORT_ORDER_LIMIT + READ_PAST));
  const orderPlaces = orders.items.map((order) => distributorIdOfPath(order.path));
  const [details, liveOrders, staff] = await Promise.all([
    readOrderDetails(uid, orders.items),
    readLiveOrders(uid, orderPlaces),
    readStaffSide(uid, basics.memberships),
  ]);
  const source: AccountExportSource = {
    uid,
    signInAccount: readSignInAccount(),
    ...basics,
    foundedDistributors: founded.filter((entry) => entry !== null),
    orders: { items: details, hasMore: orders.hasMore },
    liveOrders,
    ...staff,
  };
  return {
    fileName: exportFileName(now),
    content: serializeAccountExport(buildAccountExport(source, now)),
    notices: truncationNotices(source),
  };
}
