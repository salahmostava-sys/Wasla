import { orderService } from '@services/orderService';
import { ordersSpreadsheetService } from '@services/ordersSpreadsheetService';
import { defaultQueryRetry } from '@shared/lib/query';
import { monthYear } from '@modules/orders/lib/dateMonth';
import { ordersQueryKeys } from '@modules/orders/hooks/ordersQueryKeys';

/**
 * Query definitions shared by the orders tabs. A key and its queryFn travel
 * together: two observers of one key with different queryFns would overwrite
 * each other's cache shape. Tabs shape the data with `select` / useMemo.
 */
const SHARED_OPTIONS = {
  retry: defaultQueryRetry,
  staleTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export const ordersBaseQuery = (uid: string, year: number, month: number) => ({
  ...SHARED_OPTIONS,
  queryKey: ordersQueryKeys(uid).base(year, month),
  queryFn: () => ordersSpreadsheetService.getBase(monthYear(year, month)),
});

export const ordersMonthRawQuery = (uid: string, year: number, month: number) => ({
  ...SHARED_OPTIONS,
  queryKey: ordersQueryKeys(uid).monthRaw(year, month),
  queryFn: async () => (await orderService.getMonthRaw(year, month)) || [],
});

export const ordersMonthLockQuery = (uid: string, year: number, month: number) => ({
  ...SHARED_OPTIONS,
  queryKey: ordersQueryKeys(uid).monthLock(year, month),
  queryFn: () => orderService.getMonthLockStatus(monthYear(year, month)),
});

export const ordersMonthTargetsQuery = (uid: string, year: number, month: number) => ({
  ...SHARED_OPTIONS,
  queryKey: ordersQueryKeys(uid).monthTargets(year, month),
  queryFn: async () => (await orderService.getAppTargets(monthYear(year, month))) || [],
});

/** Employees with at least one daily_orders row in the month — same set the
 * monthly-activity service exposes as `orderEmployeeIds`, read from rows the
 * tab already loaded instead of a second scan of daily_orders. */
export function collectOrderEmployeeIds(
  rows: ReadonlyArray<{ employee_id: string | null }> | undefined,
): Set<string> | undefined {
  if (!rows) return undefined;
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.employee_id) ids.add(row.employee_id);
  }
  return ids;
}
