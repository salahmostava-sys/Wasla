import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { toast } from '@shared/components/ui/sonner';
import { Button } from '@shared/components/ui/button';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { shiftService } from '@services/shiftService';
import { orderService } from '@services/orderService';
import { isShiftCapableApp } from '@shared/lib/workType';
import { ShiftsTab } from '@modules/orders/components/ShiftsTab';
import type { ShiftRow } from '@modules/orders/lib/shiftsGrid';
import { shiftYearMonth } from '@modules/orders/lib/dateMonth';
import { getErrorMessage } from '@services/serviceError';
import { payrollMonthChanged } from '@modules/salaries/lib/payrollFreshness';
import { tl as tlNow } from '@app/i18n/literals';

function toShiftDate(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function ShiftsTabWrapper(props?: Readonly<{ actionsContainer?: HTMLElement | null }>) {
  const { actionsContainer } = props ?? {};
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions } = usePermissions('orders');
  const { selectedMonth: globalMonth, setSelectedMonth } = useTemporalContext();
  const queryClient = useQueryClient();

  const [yearStr, monthStr] = globalMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  const employeesQuery = useQuery({
    queryKey: ['employees', 'base', uid],
    queryFn: () => orderService.getBaseEmployees(),
    enabled,
  });
  const employees = useMemo(() => employeesQuery.data ?? [], [employeesQuery.data]);

  const appsQuery = useQuery({
    queryKey: ['apps', 'active', uid, globalMonth],
    queryFn: () => orderService.getActiveApps(globalMonth),
    enabled,
  });
  const apps = useMemo(() => appsQuery.data ?? [], [appsQuery.data]);

  const employeeAppsQuery = useQuery({
    queryKey: ['employee-apps', uid],
    queryFn: () => orderService.getEmployeeAppAssignments(),
    enabled,
  });
  const employeeApps = useMemo(() => employeeAppsQuery.data ?? [], [employeeAppsQuery.data]);

  const [chosenAppId, setChosenAppId] = useState<string | null>(null);

  /**
   * The shift app the grid edits. Saving replaces this app's month, so the grid
   * must hold only this app's shifts and employees — never a mix of shift apps.
   */
  const shiftAppId = useMemo(() => {
    const shiftApps = apps.filter(isShiftCapableApp);
    return shiftApps.find((a) => a.id === chosenAppId)?.id ?? shiftApps[0]?.id ?? '';
  }, [apps, chosenAppId]);

  const shiftEmployeeIds = useMemo(() => {
    const ids = new Set<string>();
    employeeApps.forEach((ea) => {
      if (ea.app_id === shiftAppId) ids.add(ea.employee_id);
    });
    return ids;
  }, [employeeApps, shiftAppId]);

  const shiftEmployees = useMemo(
    () => employees.filter((e) => shiftEmployeeIds.has(e.id)),
    [employees, shiftEmployeeIds],
  );

  const shiftsQuery = useQuery({
    queryKey: ['shifts', 'month', globalMonth, uid],
    queryFn: () => shiftService.getByMonth(globalMonth),
    enabled,
  });
  const shifts = useMemo(() => shiftsQuery.data ?? [], [shiftsQuery.data]);
  const isLoading = shiftsQuery.isLoading || appsQuery.isLoading || employeesQuery.isLoading || employeeAppsQuery.isLoading;
  const loadError = shiftsQuery.error ?? appsQuery.error ?? employeesQuery.error ?? employeeAppsQuery.error;
  const hasLoadError = Boolean(
    shiftsQuery.isError || appsQuery.isError || employeesQuery.isError || employeeAppsQuery.isError,
  );
  const allLoaded = shiftsQuery.isSuccess && appsQuery.isSuccess && employeesQuery.isSuccess && employeeAppsQuery.isSuccess;

  const handleRetryLoad = useCallback(() => {
    return Promise.all([
      employeesQuery.refetch(),
      appsQuery.refetch(),
      employeeAppsQuery.refetch(),
      shiftsQuery.refetch(),
    ]);
  }, [appsQuery, employeeAppsQuery, employeesQuery, shiftsQuery]);

  // A stable array: ShiftsTab rebuilds its grid whenever this identity changes.
  const appShifts = useMemo(
    () => shifts
      .filter((s) => s.app_id === shiftAppId)
      .map((s) => ({ ...s, date: toShiftDate((s as Record<string, unknown>).date) })),
    [shifts, shiftAppId],
  );

  const handlePrevMonth = useCallback(() => {
    const n = shiftYearMonth(year, month, -1);
    setSelectedMonth(`${n.y}-${String(n.m).padStart(2, '0')}`);
  }, [year, month, setSelectedMonth]);

  const handleNextMonth = useCallback(() => {
    const n = shiftYearMonth(year, month, 1);
    setSelectedMonth(`${n.y}-${String(n.m).padStart(2, '0')}`);
  }, [year, month, setSelectedMonth]);

  const handleSave = useCallback(
    async (shiftsData: ShiftRow[]) => {
      if (hasLoadError || !allLoaded) {
        toast.error(tlNow('تعذر الحفظ قبل اكتمال تحميل بيانات الشهر بنجاح'));
        return;
      }
      try {
        const rows = shiftsData.map((shift) => ({
          employee_id: shift.employee_id,
          app_id: shift.app_id,
          date: shift.date,
          hours_worked: shift.hours_worked,
          notes: shift.notes ?? undefined,
        }));

        // Full-sync: replace every row of this month+app with the grid, so cells
        // changed to absent/unset are cleared (including old leave records changed
        // back to absent). With an app this is one atomic RPC (old two-step path
        // only while the migration is pending); without one there is nothing to replace.
        if (shiftAppId) {
          await shiftService.replaceMonthForApp(year, month, shiftAppId, rows);
        } else if (rows.length > 0) {
          await shiftService.bulkUpsert(rows);
        }

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['shifts'] }),
          queryClient.invalidateQueries({ queryKey: ['employees', uid, 'active-ids', globalMonth] }),
          payrollMonthChanged(queryClient, uid, globalMonth),
        ]);
        toast.success(tlNow('تم حفظ بيانات الدوام بنجاح'));
      } catch (error) {
        const message = getErrorMessage(error, tlNow('فشل حفظ البيانات'));
        toast.error(tlNow('خطأ'), { description: message });
        throw error;
      }
    },
    [allLoaded, globalMonth, hasLoadError, queryClient, uid, shiftAppId, year, month],
  );

  if (hasLoadError) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">{tlNow('تعذر تحميل بيانات الدوام لهذا الشهر')}</p>
            <p className="text-xs opacity-90 mt-0.5">
              {getErrorMessage(loadError, tlNow('تم تعطيل الحفظ مؤقتاً لحماية بيانات الشهر من الكتابة فوقها بقيم فارغة.'))}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleRetryLoad}>
          {tlNow('إعادة المحاولة')}
        </Button>
      </div>
    );
  }

  return (
    <ShiftsTab
      year={year}
      month={month}
      shifts={appShifts}
      employees={shiftEmployees}
      allEmployees={employees}
      apps={apps}
      selectedAppId={shiftAppId}
      onSelectApp={setChosenAppId}
      loading={isLoading}
      onPrevMonth={handlePrevMonth}
      onNextMonth={handleNextMonth}
      onSave={handleSave}
      canEdit={permissions.can_edit && allLoaded && !hasLoadError}
      actionsContainer={actionsContainer}
    />
  );
}
