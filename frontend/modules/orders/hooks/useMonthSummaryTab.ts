import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@shared/components/ui/sonner';
import { TOAST_ERROR_GENERIC, TOAST_SUCCESS_EDIT } from '@shared/lib/toastMessages';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { isOrderCapableApp } from '@shared/lib/workType';
import { orderService } from '@services/orderService';
import { filterEmployeesForOrdersMonth } from '@shared/lib/employeeVisibility';
import type { App, DailyData, Employee, OrdersEmployeeSortField } from '@modules/orders/types';
import { buildDailyDataMap, filterDailyDataByAppIds, getOrdersEmployeeSortPair } from '@modules/orders/lib/gridHelpers';
import { parseTargetInput } from '@modules/orders/lib/targetInput';
import { getDaysInMonth, monthYear } from '@modules/orders/lib/dateMonth';
import {
  collectOrderEmployeeIds,
  ordersBaseQuery,
  ordersMonthLockQuery,
  ordersMonthRawQuery,
  ordersMonthTargetsQuery,
} from '@modules/orders/hooks/ordersQueries';
import { ordersQueryKeys } from '@modules/orders/hooks/ordersQueryKeys';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { getErrorMessage } from '@services/serviceError';
import { tl as tlNow } from '@app/i18n/literals';

const EMPTY_RAW_DATA: DailyData = Object.freeze({});

type OrdersBase = Awaited<ReturnType<ReturnType<typeof ordersBaseQuery>['queryFn']>>;

// Module-level so TanStack keeps the selected value between renders. The base entry is
// shared with the grid (it also carries employee_apps, which this tab does not need).
const selectSummaryBase = (base: OrdersBase) => ({
  employees: base.employees,
  apps: base.apps.filter(isOrderCapableApp),
});
const selectLocked = (res: { locked: boolean }) => res.locked;

export function useMonthSummaryTab() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { permissions } = usePermissions('orders');
  const { selectedMonth: globalMonth, setSelectedMonth: setGlobalMonth } = useTemporalContext();

  // Derived from Global Temporal Context (YYYY-MM)
  const [yearStr, monthStr] = globalMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [employeeTargets, setEmployeeTargets] = useState<Record<string, string>>({});
  const [data, setData] = useState<DailyData>({});
  const [savingTarget, setSavingTarget] = useState<string | null>(null);
  const [isMonthLocked, setIsMonthLocked] = useState(false);
  const [sortField, setSortField] = useState<OrdersEmployeeSortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Every query below shares its cache entry with the grid / app-report tabs.
  const {
    data: summaryBaseData,
    error: summaryBaseError,
    isLoading: summaryBaseLoading,
  } = useQuery({
    ...ordersBaseQuery(uid, year, month),
    enabled,
    select: selectSummaryBase,
  });

  const { data: summaryTargets, error: summaryTargetsError } = useQuery({
    ...ordersMonthTargetsQuery(uid, year, month),
    enabled,
  });

  const { data: summaryLocked, error: summaryLockError } = useQuery({
    ...ordersMonthLockQuery(uid, year, month),
    enabled,
    select: selectLocked,
  });

  const {
    data: summaryMonthRows,
    error: summaryMonthError,
    isLoading: summaryMonthLoading,
  } = useQuery({
    ...ordersMonthRawQuery(uid, year, month),
    enabled,
  });
  const summaryMonthRawData = useMemo(
    () => (summaryMonthRows ? buildDailyDataMap(summaryMonthRows) : EMPTY_RAW_DATA),
    [summaryMonthRows],
  );
  // Orders-only activity (`orderEmployeeIds`), read from the month rows already loaded.
  const activeEmployeeIdsInMonth = useMemo(
    () => collectOrderEmployeeIds(summaryMonthRows),
    [summaryMonthRows],
  );

  const loading = summaryBaseLoading || summaryMonthLoading;

  const employees = useMemo<Employee[]>(
    () => filterEmployeesForOrdersMonth(summaryBaseData?.employees ?? [], activeEmployeeIdsInMonth),
    [summaryBaseData, activeEmployeeIdsInMonth],
  );
  const apps = useMemo<App[]>(() => summaryBaseData?.apps ?? [], [summaryBaseData]);
  const orderAppIds = useMemo(() => new Set(apps.map((app) => app.id)), [apps]);
  const filteredMonthData = useMemo(
    () => filterDailyDataByAppIds(summaryMonthRawData, orderAppIds),
    [orderAppIds, summaryMonthRawData],
  );

  useEffect(() => {
    const t: Record<string, string> = {};
    const et: Record<string, string> = {};
    (summaryTargets || []).forEach((r) => {
      t[r.app_id] = String(r.target_orders);
      if (r.employee_target_orders != null) {
        et[r.app_id] = String(r.employee_target_orders);
      }
    });
    setTargets(t);
    setEmployeeTargets(et);
  }, [summaryTargets]);

  useEffect(() => {
    setIsMonthLocked(summaryLocked ?? false);
  }, [summaryLocked]);

  useEffect(() => {
    setData(filteredMonthData);
  }, [filteredMonthData]);

  useEffect(() => {
    const error = summaryBaseError || summaryTargetsError || summaryLockError || summaryMonthError;
    if (!error) return;
    const message = getErrorMessage(error, tlNow('فشل تحميل ملخص الشهر'));
    toast.error(TOAST_ERROR_GENERIC, { description: message });
  }, [summaryBaseError, summaryTargetsError, summaryLockError, summaryMonthError]);

  const saveTargets = async (appId: string, appTargetValue: string, employeeTargetValue: string) => {
    if (isMonthLocked) return;
    const parsedAppTarget = parseTargetInput(appTargetValue, 0);
    const parsedEmployeeTarget = parseTargetInput(employeeTargetValue, null);
    if (!parsedAppTarget.ok || !parsedEmployeeTarget.ok) {
      toast.error(TOAST_ERROR_GENERIC, { description: tlNow('أدخل التارجت أرقاماً صحيحة فقط') });
      return;
    }
    const targetOrders = parsedAppTarget.value ?? 0;
    const employeeTargetOrders = parsedEmployeeTarget.value;
    const my = monthYear(year, month);
    setSavingTarget(appId);
    try {
      await orderService.upsertAppTarget(appId, my, targetOrders, employeeTargetOrders);
      // Mark the shared targets stale without refetching here: a refetch would
      // overwrite target fields still being edited on this tab. The daily app
      // report tab (and a remount of this one) then reads the saved values.
      queryClient
        .invalidateQueries({ queryKey: ordersQueryKeys(uid).monthTargets(year, month), refetchType: 'none' })
        .catch(() => {});
      toast.success(TOAST_SUCCESS_EDIT);
    } catch {
      toast.error(TOAST_ERROR_GENERIC);
    } finally {
      setSavingTarget(null);
    }
  };

  const days = getDaysInMonth(year, month);
  const dayArr = Array.from({ length: days }, (_, i) => i + 1);

  // Pre-compute per-employee totals in a single pass — O(keys)
  const empTotalsMap = useMemo(() => {
    const totals: Record<string, number> = {};
    const appIds = new Set(apps.map((a) => a.id));
    for (const [key, val] of Object.entries(data)) {
      const parts = key.split('::');
      if (parts.length !== 3) continue;
      const [empId, appId] = parts;
      if (appIds.has(appId)) {
        totals[empId] = (totals[empId] ?? 0) + val;
      }
    }
    return totals;
  }, [apps, data]);

  const empTotal = useCallback(
    (empId: string) => empTotalsMap[empId] ?? 0,
    [empTotalsMap],
  );

  // Pre-compute all app totals in a single pass over data keys — O(keys) instead of O(apps × employees × days)
  const appGrandTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    const empIds = new Set(employees.map((e) => e.id));
    const appIds = new Set(apps.map((a) => a.id));
    for (const [key, val] of Object.entries(data)) {
      const parts = key.split('::');
      if (parts.length !== 3) continue;
      const [empId, appId] = parts;
      if (empIds.has(empId) && appIds.has(appId)) {
        totals[appId] = (totals[appId] ?? 0) + val;
      }
    }
    return totals;
  }, [employees, apps, data]);

  const appGrandTotal = useCallback(
    (appId: string) => appGrandTotals[appId] ?? 0,
    [appGrandTotals],
  );

  const grandTotal = useMemo(
    () => employees.reduce((s, e) => s + empTotal(e.id), 0),
    [employees, empTotal],
  );

  const sortedEmployees = useMemo(() => {
    const sorted = [...employees].sort((a, b) => {
      const [aVal, bVal] = getOrdersEmployeeSortPair(a, b, sortField, empTotal, dayArr, data);
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        const cmp = aVal.localeCompare(bVal, 'ar');
        return sortDir === 'asc' ? cmp : -cmp;
      }
      const cmp = Number(aVal) - Number(bVal);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [employees, sortField, sortDir, data, dayArr, empTotal]);

  const handleSort = (field: OrdersEmployeeSortField) => {
    if (sortField === field) setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const prevMonth = () => {
    let py = year, pm = month - 1;
    if (pm === 0) { pm = 12; py--; }
    setGlobalMonth(`${py}-${String(pm).padStart(2, '0')}`);
  };
  const nextMonth = () => {
    let ny = year, nm = month + 1;
    if (nm === 13) { nm = 1; ny++; }
    setGlobalMonth(`${ny}-${String(nm).padStart(2, '0')}`);
  };

  return {
    year,
    month,
    loading,
    apps,
    employees,
    data,
    targets,
    setTargets,
    employeeTargets,
    setEmployeeTargets,
    savingTarget,
    isMonthLocked,
    sortedEmployees,
    days,
    dayArr,
    grandTotal,
    empTotal,
    appGrandTotal,
    saveTargets,
    handleSort,
    sortField,
    sortDir,
    prevMonth,
    nextMonth,
    permissions,
  };
}
