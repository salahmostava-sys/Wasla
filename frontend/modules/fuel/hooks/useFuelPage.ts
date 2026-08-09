import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, endOfMonth } from 'date-fns';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { orderService } from '@services/orderService';
import { useFuel } from '@modules/fuel/hooks/useFuel';
import { isEmployeeVisibleInMonth } from '@shared/lib/employeeVisibility';
import { isAdministrativeJobTitle } from '@modules/salaries/lib/salaryUtils';
import {
  calcDailyStats,
  calcMonthlyStats,
  filterDailyRows,
  filterMonthlyRows,
} from '@modules/fuel/lib/fuelCalculations';
import type {
  DailyRow,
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
  saveVehicleMileageDaily,
} from '@modules/fuel/types/fuel.types';
import { useFuelTable } from '@modules/fuel/hooks/useFuelTable';
import { useTemporalContext } from '@app/providers/TemporalContext';

const ISO_DATE_FORMAT = 'yyyy-MM-dd';
const SAVE_ERROR_TITLE = 'خطأ في الحفظ';

export function useFuelPage() { // NOSONAR: page data layer with many independent handlers
  const { toast } = useToast();
  const fuelApi = useFuel();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions } = usePermissions('fuel');
  const { selectedMonth: globalMonth } = useTemporalContext();
  const now = new Date();
  const [view, setView] = useState<'monthly' | 'daily' | 'spreadsheet'>('spreadsheet');

  const [yearStr, monthStr] = globalMonth.split('-');
  const selectedMonth = monthStr;
  const selectedYear = yearStr;
  const setSelectedMonth = () => { /* No-op, managed globally */ };
  const setSelectedYear = () => { /* No-op, managed globally */ };
  const [search, setSearch] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<string>('_all_');
  const [platformTab, setPlatformTab] = useState('all');

  const [apps, setApps] = useState<AppRow[]>([]);
  const [employeeAppLinks, setEmployeeAppLinks] = useState<{ employee_id: string; app_id: string }[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [expandedRider, setExpandedRider] = useState<string | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [newEntry, setNewEntry] = useState({ employee_id: '', date: '', km_total: '', fuel_cost: '', notes: '' });
  const [editingDaily, setEditingDaily] = useState<{ id: string; km_total: string; fuel_cost: string; notes: string } | null>(null);

  const monthYear = `${selectedYear}-${selectedMonth}`;
  const monthStart = `${monthYear}-01`;
  const monthEnd = format(endOfMonth(new Date(`${monthYear}-01`)), ISO_DATE_FORMAT);
  const todayStr = format(now, ISO_DATE_FORMAT);
  const defaultEntryDate = todayStr >= monthStart && todayStr <= monthEnd ? todayStr : monthStart;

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
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!fuelBaseData) return;
    setApps(fuelBaseData.apps);
    setEmployeeAppLinks(fuelBaseData.links);
  }, [fuelBaseData]);

  useEffect(() => {
    if (!fuelBaseError) return;
    const message = getErrorMessage(fuelBaseError, 'تعذر تحميل البيانات الأساسية');
    toast({ title: 'خطأ في تحميل البيانات', description: message, variant: 'destructive' });
  }, [fuelBaseError, toast]);

  /** Daily orders with date — used by spreadsheet view for per-day orders */
  const { data: dailyOrderRows = [] } = useQuery({
    queryKey: ['fuel', uid, 'daily-orders-by-date', monthYear],
    enabled: enabled,
    queryFn: async () => {
      const [y, m] = monthYear.split('-').map(Number);
      const rows = await orderService.getMonthRaw(y, m);
      return (rows ?? []).map(r => ({ employee_id: r.employee_id, date: r.date, orders_count: r.orders_count }));
    },
    retry: defaultQueryRetry,
    staleTime: 30_000,
  });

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
    staleTime: 60_000,
  });

  const monthOrdersMap = useMemo(() => buildOrdersMap(dailyOrderRows), [dailyOrderRows]);

  const activeEmployeeIdsInMonth = useMemo(() => {
    const ids = new Set<string>();
    Object.entries(monthOrdersMap).forEach(([employeeId, orders]) => {
      if (orders > 0) ids.add(employeeId);
    });
    return ids;
  }, [monthOrdersMap]);

  // نعرض فقط المناديب الذين لديهم طلبات فعلية في الشهر المحدد — الهاربون/منتهو الخدمة
  // والمسميات الوظيفية غير المندوبين يُستبعدون دائماً حتى لو كان لديهم طلبات.
  const ridersForTab = useMemo(() => {
    const employeesById = new Map<string, Employee>();

    Object.entries(monthOrdersMap).forEach(([employeeId, orders]) => {
      if (orders <= 0) return;
      if (employeeIdsOnPlatform && !employeeIdsOnPlatform.has(employeeId)) return;
      const employee = fuelBaseData?.employees.find((candidate) => candidate.id === employeeId);
      if (
        employee &&
        !isAdministrativeJobTitle(employee.job_title) &&
        isEmployeeVisibleInMonth(employee, activeEmployeeIdsInMonth)
      ) {
        employeesById.set(employeeId, employee);
      }
    });

    let visibleEmployees = Array.from(employeesById.values());

    if (search.trim()) {
      const normalizedSearch = search.toLowerCase();
      visibleEmployees = visibleEmployees.filter((employee) =>
        employee.name.toLowerCase().includes(normalizedSearch)
      );
    }
    return visibleEmployees.sort((first, second) => first.name.localeCompare(second.name, 'ar'));
  }, [employeeIdsOnPlatform, monthOrdersMap, activeEmployeeIdsInMonth, search, fuelBaseData]);

  useEffect(() => {
    setNewEntry(ne => ({ ...ne, date: defaultEntryDate }));
  }, [monthYear, defaultEntryDate]);

  const {
    data: mileageRowsRaw = [],
    isLoading: mileageLoading,
    error: mileageError,
    refetch: refetchMileage,
  } = useQuery({
    queryKey: ['fuel', uid, 'mileage-by-month', monthYear],
    enabled,
    queryFn: async () => {
      const ms = `${monthYear}-01`;
      const me = format(endOfMonth(new Date(`${monthYear}-01`)), ISO_DATE_FORMAT);
      const rows = await fuelApi.getDailyMileageByMonth(ms, me);
      return (rows || []) as DailyMileageResponseRow[];
    },
    retry: defaultQueryRetry,
    staleTime: 30_000,
  });

  /**
   * The whole month, before the employee/platform filters. The import merge lookup
   * must read from this, never from the filtered `dailyRows`: a single-metric import
   * carries the *other* metric over unchanged, so a rider whose existing row was
   * filtered out of view would be written back with that metric zeroed.
   */
  const monthDailyRows = useMemo(() => mapDailyRows(mileageRowsRaw), [mileageRowsRaw]);

  const dailyRows = useMemo(
    () => applyDailyFilters(monthDailyRows, selectedEmployee, employeeIdsOnPlatform),
    [monthDailyRows, selectedEmployee, employeeIdsOnPlatform],
  );

  /**
   * كل من له بيانات في الشهر المعروض على هذه الصفحة: طلبات أو قراءة بنزين.
   * Everyone with data in the displayed month on this page: orders or a fuel
   * reading. Used so a rider whose escape was recorded mid-month keeps their
   * row for the month their readings belong to.
   */
  const employeeIdsWithFuelPageDataInMonth = useMemo(() => {
    const ids = new Set(activeEmployeeIdsInMonth);
    mileageRowsRaw.forEach((row) => {
      if (row.employee_id) ids.add(row.employee_id);
    });
    return ids;
  }, [activeEmployeeIdsInMonth, mileageRowsRaw]);

  // النشطون دائماً، ومن سُجّل هروبه/إنهاء خدمته يبقى ما دامت له بيانات في الشهر.
  const employees = useMemo(
    () =>
      (fuelBaseData?.employees ?? []).filter((employee) =>
        isEmployeeVisibleInMonth(employee, employeeIdsWithFuelPageDataInMonth),
      ),
    [fuelBaseData, employeeIdsWithFuelPageDataInMonth],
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
    );
  }, [mileageRowsRaw, employeeIdsOnPlatform, monthOrdersMap, fuelBaseData, employees]);

  useEffect(() => {
    if (!mileageError) return;
    logError('[Fuel] mileage query failed', mileageError);
    toast({ title: 'خطأ في جلب البيانات', description: getErrorMessageOrFallback(mileageError, 'تعذر جلب بيانات الكيلومترات والبنزين'), variant: 'destructive' });
  }, [mileageError, toast]);

  const refresh = () => {
    refetchMileage().catch(() => {});
  };
  const loading = mileageLoading;

  const handleDeleteDaily = async (id: string) => {
    if (!confirm('هل تريد حذف هذا السجل؟')) return;
    try {
      await fuelApi.deleteDailyMileage(id);
      toast({ title: 'تم الحذف' });
      refresh();
    } catch (e) {
      logError('[Fuel] delete daily failed', e);
      const message = getErrorMessage(e);
      toast({ title: 'خطأ في الحذف', description: message, variant: 'destructive' });
    }
  };

  const submitNewEntry = async () => {
    if (!permissions.can_edit) return;
    if (!newEntry.employee_id) { toast({ title: 'اختر المندوب', variant: 'destructive' }); return; }
    if (!newEntry.date) { toast({ title: 'اختر التاريخ', variant: 'destructive' }); return; }
    const km = Number.parseFloat(newEntry.km_total) || 0;
    const fuel = Number.parseFloat(newEntry.fuel_cost) || 0;
    if (!km && !fuel) { toast({ title: 'أدخل الكيلومترات أو تكلفة البنزين', variant: 'destructive' }); return; }
    if (employeeIdsOnPlatform && !employeeIdsOnPlatform.has(newEntry.employee_id)) {
      toast({ title: 'المندوب غير مسجّل على هذه المنصة', variant: 'destructive' }); return;
    }
    setSavingEntry(true);
    try {
      await saveVehicleMileageDaily({
        employee_id: newEntry.employee_id,
        date: newEntry.date,
        km_total: km,
        fuel_cost: fuel,
        notes: newEntry.notes.trim() || null,
      }, fuelApi.upsertDailyMileage);
      toast({ title: 'تم الحفظ بنجاح' });
      setNewEntry(ne => ({ ...ne, km_total: '', fuel_cost: '', notes: '' }));
      refresh();
    } catch (e) {
      logError('[Fuel] save daily failed', e);
      const message = getErrorMessage(e);
      toast({ title: SAVE_ERROR_TITLE, description: message, variant: 'destructive' });
    } finally {
      setSavingEntry(false);
    }
  };

  const saveEditedDaily = async (row: DailyRow) => {
    if (!permissions.can_edit || !editingDaily) return;
    const km = Number.parseFloat(editingDaily.km_total) || 0;
    const fuel = Number.parseFloat(editingDaily.fuel_cost) || 0;
    if (!km && !fuel) {
      toast({ title: 'أدخل الكيلومترات أو تكلفة البنزين', variant: 'destructive' });
      return;
    }
    setSavingEntry(true);
    try {
      await saveVehicleMileageDaily(
        {
          employee_id: row.employee_id,
          date: row.date,
          km_total: km,
          fuel_cost: fuel,
          notes: editingDaily.notes.trim() || null,
        },
        fuelApi.upsertDailyMileage,
        row.id
      );
      toast({ title: 'تم تحديث السجل' });
      setEditingDaily(null);
      refresh();
    } catch (e) {
      logError('[Fuel] update daily failed', e);
      const message = getErrorMessage(e);
      toast({ title: SAVE_ERROR_TITLE, description: message, variant: 'destructive' });
    } finally {
      setSavingEntry(false);
    }
  };

  const filteredMonthly = filterMonthlyRows(monthlyRows, search);
  const filteredDaily = filterDailyRows(dailyRows, search);
  const { totalKm, totalFuel, totalOrders, avgCostPerKm } = calcMonthlyStats(filteredMonthly);
  const { dailyTotalKm, dailyTotalFuel } = calcDailyStats(filteredDaily);

  const years = Array.from({ length: 5 }, (_, i) => String(now.getFullYear() - 2 + i));

  const {
    tableRef,
    handleExportMonthly,
    handleExportDaily,
  } = useFuelTable({
    view,
    filteredMonthly,
    filteredDaily,
    selectedMonth,
    selectedYear,
  });

  const updateEditingDaily = (field: 'km_total' | 'fuel_cost' | 'notes', value: string) => {
    setEditingDaily((current) => {
      if (!current) return null;
      return { ...current, [field]: value };
    });
  };

  /**
   * Saves a single day/employee cell for the fuel-only or km-only tabs.
   * Merges with the existing row so the *other* metric is never overwritten/zeroed.
   */
  const saveMetricCell = async (employeeId: string, date: string, metric: 'km' | 'fuel', value: number) => {
    if (!permissions.can_edit) return;
    const existing = dailyRows.find((r) => r.employee_id === employeeId && r.date === date);
    try {
      await fuelApi.upsertDailyMileage(
        {
          employee_id: employeeId,
          date,
          km_total: metric === 'km' ? value : (existing?.km_total ?? 0),
          fuel_cost: metric === 'fuel' ? value : (existing?.fuel_cost ?? 0),
          notes: existing?.notes ?? null,
        },
        existing?.id
      );
      refresh();
    } catch (e) {
      logError('[Fuel] save metric cell failed', e);
      const message = getErrorMessage(e);
      toast({ title: SAVE_ERROR_TITLE, description: message, variant: 'destructive' });
    }
  };

  return {
    view,
    setView,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    search,
    setSearch,
    selectedEmployee,
    setSelectedEmployee,
    platformTab,
    setPlatformTab,
    years,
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
    saveMetricCell,
    totalKm,
    totalFuel,
    totalOrders,
    avgCostPerKm,
    dailyTotalKm,
    dailyTotalFuel,
    tableRef,
    handleExportMonthly,
    handleExportDaily,
    showImport,
    setShowImport,
    expandedRider,
    setExpandedRider,
    newEntry,
    setNewEntry,
    editingDaily,
    setEditingDaily,
    defaultEntryDate,
    savingEntry,
    submitNewEntry,
    updateEditingDaily,
    saveEditedDaily,
    handleDeleteDaily,
    permissions,
    bulkUpsertDailyMileage: fuelApi.bulkUpsertDailyMileage,
    refetchMonthly: refetchMileage,
    monthOrdersMap,
    dailyOrderRows,
    error: fuelBaseError || mileageError,
    refetch: async () => { await refetchMileage(); },
  };
}
