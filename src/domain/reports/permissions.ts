import type { MemberRole } from '../tenancy/types';

// Who reads the reports (PLAN §11, 2026-12-16; glp-domain §6.14: only the owner sees money).
// firebase/firestore.rules holds the same lists in `dailyOps` and `dailySales`.

/** The operation without money: orders, cancellations, delivery times, by driver. */
export const REPORT_READER_ROLES = ['owner', 'dispatcher'] as const satisfies readonly MemberRole[];

/** Sales, collections by method, discounts and money by driver; and the CSV exports. */
export const SALES_READER_ROLES = ['owner'] as const satisfies readonly MemberRole[];

export function canReadReports(role: MemberRole): boolean {
  return (REPORT_READER_ROLES as readonly MemberRole[]).includes(role);
}

export function canReadSales(role: MemberRole): boolean {
  return (SALES_READER_ROLES as readonly MemberRole[]).includes(role);
}

/** The CSV of orders and shifts carries totals and settlements: the owner only (PLAN 8.2). */
export const canExportCsv = canReadSales;
