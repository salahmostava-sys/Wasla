import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@shared/components/ui/sonner';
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

  const { data: employees = [] } = useQuery({
    queryKey: ['employees', 'base', uid],
    queryFn: () => orderService.getBaseEmployees(),
    enabled,
  });

  const { data: apps = [] } = useQuery({
    queryKey: ['apps', 'active', uid, globalMonth],
    queryFn: () => orderService.getActiveApps(globalMonth),
    enabled,
  });

  const { data: employeeApps = [] } = useQuery({
    queryKey: ['employee-apps', uid],
    queryFn: () => orderService.getEmployeeAppAssignments(),
    enabled,
  });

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

  const { data: shifts = [], isLoading } = useQuery({
    queryKey: ['shifts', 'month', globalMonth, uid],
    queryFn: () => shiftService.getByMonth(globalMonth),
    enabled,
  });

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
    [globalMonth, queryClient, uid, shiftAppId, year, month],
  );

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
      canEdit={permissions.can_edit}
      actionsContainer={actionsContainer}
    />
  );
}
