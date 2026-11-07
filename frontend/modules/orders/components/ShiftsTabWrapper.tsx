import { useCallback, useMemo } from 'react';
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

  const shiftAppIds = useMemo(
    () => new Set(apps.filter(isShiftCapableApp).map((a) => a.id)),
    [apps],
  );

  /** ID of the first shift-capable app — used for full-month sync on save */
  const shiftAppId = useMemo(
    () => apps.find(isShiftCapableApp)?.id ?? '',
    [apps],
  );

  const shiftEmployeeIds = useMemo(() => {
    const ids = new Set<string>();
    employeeApps.forEach((ea) => {
      if (shiftAppIds.has(ea.app_id)) ids.add(ea.employee_id);
    });
    return ids;
  }, [employeeApps, shiftAppIds]);

  const shiftEmployees = useMemo(
    () => employees.filter((e) => shiftEmployeeIds.has(e.id)),
    [employees, shiftEmployeeIds],
  );

  const { data: shifts = [], isLoading } = useQuery({
    queryKey: ['shifts', 'month', globalMonth, uid],
    queryFn: () => shiftService.getByMonth(globalMonth),
    enabled,
  });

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
      shifts={shifts.map((s) => {
        const raw = s as Record<string, unknown>;
        return {
          ...s,
          date: toShiftDate(raw.date),
        };
      })}
      employees={shiftEmployees}
      allEmployees={employees}
      apps={apps}
      loading={isLoading}
      onPrevMonth={handlePrevMonth}
      onNextMonth={handleNextMonth}
      onSave={handleSave}
      canEdit={permissions.can_edit}
      actionsContainer={actionsContainer}
    />
  );
}
