import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { filterEmployeesForOrdersMonth } from '@shared/lib/employeeVisibility';
import { isOrderCapableApp } from '@shared/lib/workType';
import type { App, DailyData, Employee } from '@modules/orders/types';
import { buildAppEmployeeIdsMap, buildDailyDataMap, filterDailyDataByAppIds } from '@modules/orders/lib/gridHelpers';
import { ordersQueryKeys } from '@modules/orders/hooks/ordersQueryKeys';
import {
  collectOrderEmployeeIds,
  ordersBaseQuery,
  ordersMonthLockQuery,
  ordersMonthRawQuery,
} from '@modules/orders/hooks/ordersQueries';

/**
 * The value used while the month's orders are unavailable (loading, disabled, failed).
 * It must be ONE object: a `= {}` default in the destructuring below is a new object on
 * every render, which rebuilt `spreadsheetMonthData` every render and drove
 * useSpreadsheetGrid's sync effect (setData → render → new `{}` → setData …) into
 * React's "Maximum update depth exceeded" loop on /orders.
 */
const NO_MONTH_DATA: DailyData = Object.freeze({});

type SpreadsheetBase = Awaited<ReturnType<ReturnType<typeof ordersBaseQuery>['queryFn']>>;

// Module-level selects: TanStack re-runs an inline `select` on every render, and this
// one builds Sets that structural sharing cannot reuse, so an inline version handed
// the grid a new base object (and re-filtered every employee) on each render.
function selectSpreadsheetBase(base: SpreadsheetBase) {
  const apps = base.apps.filter(isOrderCapableApp);
  const appIds = new Set(apps.map((app) => app.id));

  return {
    employees: base.employees,
    apps,
    appEmployeeIdsMap: buildAppEmployeeIdsMap(
      base.employeeApps.filter((assignment) => appIds.has(assignment.app_id)),
    ),
  };
}

const selectLocked = (res: { locked: boolean }) => res.locked;

export function useSpreadsheetQueries(
  uid: string,
  enabled: boolean,
  year: number,
  month: number,
) {
  const qk = useMemo(() => ordersQueryKeys(uid), [uid]);

  const {
    data: spreadsheetBaseData,
    error: spreadsheetBaseError,
    isLoading: spreadsheetBaseLoading,
  } = useQuery({
    ...ordersBaseQuery(uid, year, month),
    enabled,
    select: selectSpreadsheetBase,
  });

  // Raw rows (no select): the same cache entry feeds the month summary tab, and the
  // rows give both the grid map and the "has orders this month" ids in one read.
  const {
    data: spreadsheetMonthRows,
    error: spreadsheetMonthError,
    isLoading: spreadsheetMonthLoading,
  } = useQuery({
    ...ordersMonthRawQuery(uid, year, month),
    enabled,
  });

  const { data: spreadsheetMonthLock = false, error: spreadsheetLockError } = useQuery({
    ...ordersMonthLockQuery(uid, year, month),
    enabled,
    select: selectLocked,
  });

  const loading = spreadsheetBaseLoading || spreadsheetMonthLoading;

  const spreadsheetMonthRawData = useMemo(
    () => (spreadsheetMonthRows ? buildDailyDataMap(spreadsheetMonthRows) : NO_MONTH_DATA),
    [spreadsheetMonthRows],
  );
  // Orders-only activity set (`orderEmployeeIds`): derived from the month rows above
  // instead of a second daily_orders/shifts/attendance/salaries scan.
  const activeEmployeeIdsInMonth = useMemo(
    () => collectOrderEmployeeIds(spreadsheetMonthRows),
    [spreadsheetMonthRows],
  );

  const apps = useMemo<App[]>(() => spreadsheetBaseData?.apps ?? [], [spreadsheetBaseData]);
  const orderAppIds = useMemo(() => new Set(apps.map((app) => app.id)), [apps]);
  const appEmployeeIds = useMemo(
    () => spreadsheetBaseData?.appEmployeeIdsMap ?? {},
    [spreadsheetBaseData],
  );
  const spreadsheetMonthData = useMemo(
    () => filterDailyDataByAppIds(spreadsheetMonthRawData, orderAppIds),
    [orderAppIds, spreadsheetMonthRawData],
  );
  const employees = useMemo<Employee[]>(
    () => {
      const baseEmps = spreadsheetBaseData?.employees ?? [];
      return filterEmployeesForOrdersMonth(baseEmps, activeEmployeeIdsInMonth);
    },
    [spreadsheetBaseData, activeEmployeeIdsInMonth],
  );

  return {
    qk,
    spreadsheetBaseData,
    spreadsheetBaseError,
    spreadsheetMonthData,
    spreadsheetMonthError,
    spreadsheetMonthLock,
    spreadsheetLockError,
    loading,
    apps,
    appEmployeeIds,
    employees,
  };
}
