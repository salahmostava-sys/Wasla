import { useMemo, useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MonthTarget } from '@services/orderService';
import { ordersMonthTargetsQuery } from '@modules/orders/hooks/ordersQueries';

import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { useSpreadsheetQueries } from '@modules/orders/hooks/useSpreadsheetQueries';
import { getDaysInMonth, monthYear } from '@modules/orders/lib/dateMonth';
import { exportDailyAppReportExcel, printDailyAppReportTable } from '@modules/orders/lib/spreadsheetFileOps';
import { toast } from '@shared/components/ui/sonner';
import { getErrorMessage } from '@services/serviceError';
import { useAppColors, getAppColor as getAppColorFunction } from '@shared/hooks/useAppColors';
import { buildDailyAppReportRows } from '@modules/orders/lib/dailyAppReportModel';
import { useTl } from '@app/i18n/literals';

type AppTargetRow = { app_id: string; target_orders: number; employee_target_orders: number | null };

// Same projection orderService.getMonthTargets applies; module-level so select stays memoized.
const selectMonthTargets = (rows: readonly AppTargetRow[]): MonthTarget[] =>
  rows.map((target) => ({
    app_id: target.app_id,
    target_orders: target.target_orders,
    employee_target_orders: target.employee_target_orders,
  }));

export function useDailyAppReportTab() {
  const tl = useTl();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { selectedMonth: globalMonth, setSelectedMonth: setGlobalMonth } = useTemporalContext();
  const { apps: colorApps } = useAppColors();

  const getAppColor = (appId: string) => {
    const app = sq.apps.find((a) => a.id === appId);
    if (!app) return '#1e40af';
    return getAppColorFunction(colorApps, app.name).solid;
  };

  const [yearStr, monthStr] = globalMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  const monthKey = monthYear(year, month);
  const sq = useSpreadsheetQueries(uid, enabled, year, month);
  const daysInMonth = getDaysInMonth(year, month);

  const [selectedApp, setSelectedApp] = useState<string>('');
  const [startDay, setStartDay] = useState<number>(1);
  const [endDay, setEndDay] = useState<number>(daysInMonth);

  // A day-range picked in a longer month (e.g. day 31) would otherwise stay
  // selected — and out of range — after navigating to a shorter month.
  useEffect(() => {
    setStartDay(1);
    setEndDay(daysInMonth);
  }, [monthKey, daysInMonth]);

  // Shared with the month summary tab (account-scoped key, same cache entry).
  const { data: targetsData } = useQuery({
    ...ordersMonthTargetsQuery(uid, year, month),
    enabled: enabled && !!monthKey,
    select: selectMonthTargets,
  });


  // Auto select first app if not selected
  useEffect(() => {
    if (sq.apps.length > 0 && !selectedApp) {
      setSelectedApp(sq.apps[0].id);
    }
  }, [sq.apps, selectedApp]);



  const exportExcel = async () => {
    if (!selectedApp) return;
    try {
      await exportDailyAppReportExcel({
        year, month, startDay, endDay, appId: selectedApp,
        employees: sq.employees,
        data: sq.spreadsheetMonthData,
        apps: sq.apps,
        appEmployeeIds: sq.appEmployeeIds,
      });
    } catch (e: unknown) {
      toast.error(tl('حدث خطأ أثناء تصدير ملف الإكسل'), { description: getErrorMessage(e) });
    }
  };

  const printPdf = async () => {
    if (!selectedApp) return;
    try {
      await printDailyAppReportTable({
        year, month, startDay, endDay, appId: selectedApp,
        employees: sq.employees,
        data: sq.spreadsheetMonthData,
        apps: sq.apps,
        appEmployeeIds: sq.appEmployeeIds,
      });
    } catch (e: unknown) {
      toast.error(tl('حدث خطأ أثناء التجهيز للطباعة'), { description: getErrorMessage(e) });
    }
  };

  const nextMonth = () => {
    const d = new Date(year, month, 1);
    const ny = d.getFullYear();
    const nm = d.getMonth() + 1;
    setGlobalMonth(`${ny}-${String(nm).padStart(2, '0')}`);
  };

  const prevMonth = () => {
    const d = new Date(year, month - 2, 1);
    const ny = d.getFullYear();
    const nm = d.getMonth() + 1;
    setGlobalMonth(`${ny}-${String(nm).padStart(2, '0')}`);
  };

  // Build report data to preview
  const previewData = useMemo(() => {
    if (!selectedApp || sq.loading) return [];
    return buildDailyAppReportRows({
      employees: sq.employees,
      apps: sq.apps,
      selectedAppId: selectedApp,
      data: sq.spreadsheetMonthData,
      targets: targetsData ?? [],
      employeeAppIdsByApp: sq.appEmployeeIds,
      year,
      month,
      startDay,
      endDay,
    });
  }, [selectedApp, sq.loading, sq.employees, sq.apps, sq.appEmployeeIds, sq.spreadsheetMonthData, year, month, startDay, endDay, targetsData]);

  return {
    loading: sq.loading,
    apps: sq.apps,
    year,
    month,
    daysInMonth,
    selectedApp,
    setSelectedApp,
    startDay,
    setStartDay,
    endDay,
    setEndDay,
    exportExcel,
    printPdf,
    prevMonth,
    nextMonth,
    previewData,
    getAppColor,
  };
}
