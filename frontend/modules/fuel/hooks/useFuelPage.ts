import { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { monthBounds } from '@shared/lib/businessMonth';
import { useTranslation } from 'react-i18next';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { logError, runSafe } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { orderService } from '@services/orderService';
import { useFuel } from '@modules/fuel/hooks/useFuel';
import { payrollMonthChanged } from '@modules/salaries/lib/payrollFreshness';
import { isAdministrativeJobTitle, isEmployeeVisibleInMonth } from '@shared/lib/employeeVisibility';
import {
  calcMonthlyStats,
  filterDailyRows,
  filterMonthlyRows,
} from '@modules/fuel/lib/fuelCalculations';
import type {
  DailyMileageResponseRow,
  Employee,
  AppRow,
} from '@modules/fuel/types/fuel.types';
import {
  getErrorMessageOrFallback,
  buildOrdersMap,
  buildVehicleMap,
  buildMonthlyAggMap,
  buildMonthlyRows,
  mapDailyRows,
  applyDailyFilters,
  filterOrderRowsByPlatform,
} from '@modules/fuel/types/fuel.types';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { useUrlParamState } from '@shared/hooks/useUrlParamState';

type MileageMetricValues = Pick<DailyMileageResponseRow, 'km_total' | 'fuel_cost'>;

/** One metric takes the new value; the other keeps the saved row's value (or 0 on a new row). */
function mergeMetricValues(
  existing: MileageMetricValues | undefined,
  metric: 'km' | 'fuel',
  value: number,
): MileageMetricValues {
  return {
    km_total: metric === 'km' ? value : (existing?.km_total ?? 0),
    fuel_cost: metric === 'fuel' ? value : (existing?.fuel_cost ?? 0),
  };
}

export function useFuelPage() { // NOSONAR: page data layer with many independent handlers
  const { toast } = useToast();
  const { t } = useTranslation();
  const fuelApi = useFuel();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions } = usePermissions('fuel');
  const queryClient = useQueryClient();
  const { selectedMonth: globalMonth } = useTemporalContext();

  // الشهر يُدار عالمياً من `TemporalContext` — الصفحة تقرأه ولا تملك اختياره.
  const [yearStr, monthStr] = globalMonth.split('-');
  const selectedMonth = monthStr;
  const selectedYear = yearStr;
  const [search, setSearch] = useUrlParamState('search');
  // The input and URL follow `search` immediately; row filtering trails at low priority.
  const filterSearch = useDeferredValue(search);
  const [platformTab, setPlatformTab] = useUrlParamState('platform', 'all');

  const [apps, setApps] = useState<AppRow[]>([]);
  const [employeeAppLinks, setEmployeeAppLinks] = useState<{ employee_id: string; app_id: string }[]>([]);

  const monthYear = `${selectedYear}-${selectedMonth}`;
  const monthStart = `${monthYear}-01`;
  const monthEnd = monthBounds(monthYear).to;

  const employeeIdsOnPlatform = useMemo(() => {
    if (platformTab === 'all') return null;
    const set = new Set<string>();
    employeeAppLinks.forEach(l => {
      if (l.app_id === platformTab) set.add(l.employee_id);
    });
    return set;
  }, [platformTab, employeeAppLinks]);

  const { data: fuelBaseData, error: fuelBaseError } = useQuery({
    queryKey: ['fuel', uid, 'base-data'],
    enabled,
    queryFn: async () => {
      const [empRows, appRows, linkRows, assignmentRows] = await Promise.all([
        fuelApi.getActiveEmployees(),
        fuelApi.getActiveApps(),
        fuelApi.getActiveEmployeeAppLinks(),
        fuelApi.getActiveVehicleAssignments(),
      ]);
      const vehicleMap = buildVehicleMap((assignmentRows || []));
      const employeesWithVehicles = (empRows || []).map((emp: Employee) => ({
        ...emp,
        vehicle: vehicleMap[emp.id] || null,
      }));
      return {
        employees: employeesWithVehicles,
        apps: (appRows || []),
        links: (linkRows || []),
        vehicleMap,
      };
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!fuelBaseData) return;
    setApps(fuelBaseData.apps);
    setEmployeeAppLinks(fuelBaseData.links);
  }, [fuelBaseData]);

  useEffect(() => {
    if (!fuelBaseError) return;
    const message = getErrorMessage(fuelBaseError, t('fuelBaseDataError'));
    toast({ title: t('fuelLoadDataError'), description: message, variant: 'destructive' });
  }, [fuelBaseError, toast, t]);

  /** Daily orders with date — used by the summary grid for per-day orders. */
  const { data: allOrderRows = [] } = useQuery({
    queryKey: ['fuel', uid, 'daily-orders-by-date', monthYear],
    enabled: enabled,
    queryFn: async () => {
      const [y, m] = monthYear.split('-').map(Number);
      const rows = await orderService.getMonthRaw(y, m);
      return (rows ?? []).map(r => ({
        employee_id: r.employee_id,
        // مطلوب لتقييد العدّ بالمنصة المختارة — بدونه كان تبويب المنصة يفلتر
        // *من* يظهر فقط، ويعرض لكل مندوب طلباته على كل المنصات مجموعة، فتُضخَّم
        // «إجمالي الطلبات» ويهبط «معدل الاستهلاك» زوراً.
        app_id: r.app_id,
        date: r.date,
        orders_count: r.orders_count,
      }));
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  /** الطلبات بعد تقييدها بالمنصة المختارة — هي ما تُعرض وتُجمَع وتُصدَّر وتُطبع. */
  const dailyOrderRows = useMemo(
    () => filterOrderRowsByPlatform(allOrderRows, platformTab),
    [allOrderRows, platformTab],
  );

  /**
   * Every vehicle assignment overlapping this month, not just the currently-
   * active one — used to attribute an imported plate-identified reading to
   * whoever actually held that motorcycle on the specific day it covers.
   */
  const { data: assignmentHistory = [] } = useQuery({
    queryKey: ['fuel', uid, 'assignment-history', monthYear],
    enabled,
    queryFn: async () => {
      const rows = await fuelApi.getVehicleAssignmentHistory(monthStart, monthEnd);
      return (rows ?? []).map(r => ({
        employee_id: r.employee_id,
        start_date: r.start_date,
        end_date: r.end_date,
        plate_number: r.vehicles?.plate_number ?? '',
        plate_number_en: r.vehicles?.plate_number_en ?? null,
      })).filter(r => r.plate_number || r.plate_number_en);
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const monthOrdersMap = useMemo(() => buildOrdersMap(dailyOrderRows), [dailyOrderRows]);
  const mileageQueryKey = useMemo(() => ['fuel', uid, 'mileage-by-month', monthYear] as const, [uid, monthYear]);

  /**
   * من له نشاط في الشهر المعروض — عمداً غير مقيَّد بالمنصة. هذه إجابة سؤال «هل لهذا
   * الموظف بيانات في هذا الشهر أصلاً؟» التي تحكم إبقاء الهارب/منتهي الخدمة ظاهراً،
   * وهي لا تتغيّر بتغيير التبويب. تقييدها بالمنصة كان سيُخفي مندوباً عمل على منصة
   * أخرى من قوائم مطابقة الأسماء عند الاستيراد.
   */
  const activeEmployeeIdsInMonth = useMemo(() => {
    const ids = new Set<string>();
    allOrderRows.forEach((row) => {
      if (Number(row.orders_count) > 0) ids.add(row.employee_id);
    });
    return ids;
  }, [allOrderRows]);

  // نعرض المناديب الذين لديهم طلبات فعلية في الشهر المحدد، أو الذين لديهم دباب مخصص —
  // حتى لو لم تكن لهم طلبات تظهر في الشهر. المسميات الوظيفية الإدارية والمخزنية
  // تُستبعد دائماً، أما الهارب/منتهي الخدمة فيبقى ظاهراً في الشهر الذي له فيه نشاط.
  const ridersForTab = useMemo(() => {
    const employeesById = new Map<string, Employee>();
    const baseEmployeesById = new Map((fuelBaseData?.employees ?? []).map((employee) => [employee.id, employee]));

    // أولاً: المناديب الذين لديهم طلبات على المنصة المختارة
    Object.entries(monthOrdersMap).forEach(([employeeId, orders]) => {
      if (orders <= 0) return;
      if (employeeIdsOnPlatform && !employeeIdsOnPlatform.has(employeeId)) return;
      const employee = baseEmployeesById.get(employeeId);
      if (
        employee &&
        !isAdministrativeJobTitle(employee.job_title) &&
        isEmployeeVisibleInMonth(employee, activeEmployeeIdsInMonth)
      ) {
        employeesById.set(employeeId, employee);
      }
    });

    // ثانياً: أي موظف لديه دباب مخصص — يظهر في الصفحات الثلاث حتى بلا طلبات
    fuelBaseData?.employees.forEach((employee) => {
      if (employeesById.has(employee.id)) return; // مُضاف بالفعل
      if (!employee.vehicle) return; // لا دباب
      if (isAdministrativeJobTitle(employee.job_title)) return;
      if (employeeIdsOnPlatform && !employeeIdsOnPlatform.has(employee.id)) return;
      if (!isEmployeeVisibleInMonth(employee, activeEmployeeIdsInMonth)) return;
      employeesById.set(employee.id, employee);
    });

    let visibleEmployees = Array.from(employeesById.values());

    if (filterSearch.trim()) {
      const normalizedSearch = filterSearch.toLowerCase();
      visibleEmployees = visibleEmployees.filter((employee) =>
        employee.name.toLowerCase().includes(normalizedSearch)
      );
    }
    return visibleEmployees.sort((first, second) => first.name.localeCompare(second.name, 'ar'));
  }, [employeeIdsOnPlatform, monthOrdersMap, activeEmployeeIdsInMonth, filterSearch, fuelBaseData]);

  const {
    data: mileageRowsRaw = [],
    isLoading: mileageLoading,
    isFetching: mileageFetching,
    error: mileageError,
    refetch: refetchMileage,
  } = useQuery({
    queryKey: mileageQueryKey,
    enabled,
    queryFn: async () => {
      const rows = await fuelApi.getDailyMileageByMonth(monthStart, monthEnd);
      return (rows || []) as DailyMileageResponseRow[];
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  /**
   * The whole month, before the platform filter. The import merge lookup must read
   * from this, never from the filtered `dailyRows`: a single-metric import carries
   * the *other* metric over unchanged, so a rider whose existing row was filtered
   * out of view would be written back with that metric zeroed.
   */
  const monthDailyRows = useMemo(() => mapDailyRows(mileageRowsRaw), [mileageRowsRaw]);

  const dailyRows = useMemo(
    () => applyDailyFilters(monthDailyRows, employeeIdsOnPlatform),
    [monthDailyRows, employeeIdsOnPlatform],
  );

  // النشطون دائماً، ومن سُجّل هروبه/إنهاء خدمته يبقى ما دامت له بيانات في الشهر.
  const employees = useMemo(
    () =>
      (fuelBaseData?.employees ?? []).filter((employee) =>
        isEmployeeVisibleInMonth(employee, activeEmployeeIdsInMonth),
      ),
    [fuelBaseData, activeEmployeeIdsInMonth],
  );

  const monthlyRows = useMemo(() => {
    const aggMap = buildMonthlyAggMap(mileageRowsRaw, employeeIdsOnPlatform);
    const allEmployees = fuelBaseData?.employees?.length ? fuelBaseData.employees : employees;
    return buildMonthlyRows(
      aggMap,
      monthOrdersMap,
      fuelBaseData?.vehicleMap ?? {},
      allEmployees,
      employeeIdsOnPlatform,
      activeEmployeeIdsInMonth,
    );
  }, [mileageRowsRaw, employeeIdsOnPlatform, monthOrdersMap, fuelBaseData, employees, activeEmployeeIdsInMonth]);

  useEffect(() => {
    if (!mileageError) return;
    logError('[Fuel] mileage query failed', mileageError);
    toast({
      title: t('fuelFetchDataError'),
      description: getErrorMessageOrFallback(mileageError, t('fuelMileageFetchError')),
      variant: 'destructive',
    });
  }, [mileageError, toast, t]);

  /** Fuel cost feeds the salary context, so a write here makes that month's payroll stale. */
  const markPayrollStale = () => payrollMonthChanged(queryClient, uid, monthYear);
  const refreshAfterImport = async () => {
    await Promise.all([refetchMileage(), markPayrollStale()]);
  };
  const loading = mileageLoading;

  const filteredMonthly = useMemo(() => filterMonthlyRows(monthlyRows, filterSearch), [monthlyRows, filterSearch]);
  const filteredDaily = useMemo(() => filterDailyRows(dailyRows, filterSearch), [dailyRows, filterSearch]);
  const { totalKm, totalFuel, totalOrders, avgCostPerKm } = useMemo(
    () => calcMonthlyStats(filteredMonthly),
    [filteredMonthly],
  );

  /** Writes one row's values into the cached month (or restores them on a failed save). */
  const patchMileageRow = (rowId: string, values: MileageMetricValues) => {
    queryClient.setQueryData<DailyMileageResponseRow[]>(mileageQueryKey, (rows) =>
      rows?.map((row) => (row.id === rowId ? { ...row, ...values } : row)),
    );
  };

  /**
   * Patches an existing row in the cache before its save (no month refetch per cell).
   * Returns whether an in-flight refetch was cancelled: cancelling reverts the cache to
   * its pre-fetch state, which can drop a row saved moments ago.
   */
  const patchBeforeSave = async (rowId: string, values: MileageMetricValues) => {
    const cancelledFetch = queryClient.isFetching({ queryKey: mileageQueryKey }) > 0;
    await queryClient.cancelQueries({ queryKey: mileageQueryKey });
    patchMileageRow(rowId, values);
    return cancelledFetch;
  };

  /**
   * A row patched in place only needs its cache marked stale. A new row (or one whose
   * patch raced a cancelled refetch) refetches, because the next save needs its server id.
   */
  const refreshAfterSave = (patchedInPlace: boolean) => {
    runSafe(
      patchedInPlace
        ? queryClient.invalidateQueries({ queryKey: mileageQueryKey, refetchType: 'none' })
        : refetchMileage(),
      '[Fuel] mileage refresh after save failed',
    );
    runSafe(markPayrollStale(), '[Fuel] payroll freshness update failed');
  };

  /** Restores a patched row after a failed save. */
  const rollbackFailedSave = (row: DailyMileageResponseRow) => {
    patchMileageRow(row.id, { km_total: row.km_total, fuel_cost: row.fuel_cost });
    // An overlapping save on the same row may have succeeded; re-read the server.
    runSafe(refetchMileage(), '[Fuel] mileage refresh after failed save failed');
  };

  /**
   * Saves a single day/employee cell for the fuel-only or km-only tabs.
   * Merges with the existing row so the *other* metric is never overwritten/zeroed.
   *
   * يقرأ من `monthDailyRows` غير المفلترة لا من `dailyRows` — لنفس سبب الاستيراد
   * الموضّح فوق: الحفظ يعيد كتابة المقياس الآخر كما هو، فلو كان صف المندوب مخفياً
   * بفلتر المنصة لكُتب ذلك المقياس بصفر.
   */
  const saveMetricCell = async (employeeId: string, date: string, metric: 'km' | 'fuel', value: number) => {
    if (!permissions.can_edit) return;
    const existing = monthDailyRows.find((r) => r.employee_id === employeeId && r.date === date);
    const nextValues = mergeMetricValues(existing, metric, value);
    const patchedRow = existing?.id ? existing : undefined;
    const cancelledFetch = patchedRow ? await patchBeforeSave(patchedRow.id, nextValues) : false;
    try {
      await fuelApi.upsertDailyMileage(
        { employee_id: employeeId, date, ...nextValues, notes: existing?.notes ?? null },
        patchedRow?.id,
      );
      refreshAfterSave(Boolean(patchedRow) && !cancelledFetch);
    } catch (e) {
      if (patchedRow) rollbackFailedSave(patchedRow);
      logError('[Fuel] save metric cell failed', e);
      toast({ title: t('fuelSaveError'), description: getErrorMessage(e), variant: 'destructive' });
    }
  };

  return {
    selectedMonth,
    selectedYear,
    search,
    /** Deferred copy of `search` that the row filtering reads. */
    filterSearch,
    setSearch,
    platformTab,
    setPlatformTab,
    employees,
    apps,
    monthYear,
    ridersForTab,
    assignmentHistory,
    loading,
    filteredMonthly,
    filteredDaily,
    dailyRows,
    monthDailyRows,
    dailyOrderRows,
    monthOrdersMap,
    saveMetricCell,
    totalKm,
    totalFuel,
    totalOrders,
    avgCostPerKm,
    permissions,
    bulkUpsertDailyMileage: fuelApi.bulkUpsertDailyMileage,
    error: fuelBaseError || mileageError,
    /** Mileage failed to load: the month's totals are unknown, not zero. */
    mileageError,
    mileageFetching,
    refetch: async () => { await refetchMileage(); },
    /** Refetch mileage and mark the month's payroll stale after a bulk import. */
    refreshAfterImport,
  };
}
