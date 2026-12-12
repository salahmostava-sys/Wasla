import { daysInMonth as getDaysInMonthKey, elapsedDaysInMonth } from '@shared/lib/businessMonth';
import type { AppUpsertPayload } from '@services/appService';
import type { WorkType } from '@shared/types/shifts';
import type {
  AppData,
  AppEmployee,
  AppEmployeeAssignmentRow,
  AppEmployeeOrderRow,
  AppFormValues,
  AppMonthlyOrderRow,
} from '@modules/apps/types';
import type { Json } from '@services/supabase/types';
import { isEmployeeVisibleInMonth } from '@shared/lib/employeeVisibility';

type AppOverviewSource = {
  id: string;
  name: string;
  name_en: string | null;
  brand_color: string;
  text_color: string;
  is_active: boolean;
  is_active_this_month?: boolean;
  custom_columns?: Json | null;
  work_type?: WorkType | null;
  logo_url?: string | null;
  track_hours?: boolean | null;
  monthly_hours_target?: number | null;
  default_shift_hours?: number | null;
};

import { getContrastText } from '@shared/hooks/useAppColors';

// Implementation lives in shared/ to keep this module and useAppColors acyclic;
// re-exported here so existing `@modules/apps/lib/appsModel` consumers keep working.
import { normalizeCustomColumns } from '@shared/lib/customColumns';
export { normalizeCustomColumns };

export const toAppFormValues = (app?: Partial<AppData> | null): AppFormValues => {
  const brand_color = app?.brand_color ?? '#1e40af';
  return {
    name: app?.name ?? '',
    name_en: app?.name_en ?? '',
    brand_color,
    text_color: app?.text_color ?? getContrastText(brand_color),
    is_active: app?.is_active ?? true,
    custom_columns: normalizeCustomColumns(app?.custom_columns),
  };
};

export const toAppUpsertPayload = (values: AppFormValues): AppUpsertPayload => ({
  name: values.name.trim(),
  name_en: values.name_en.trim() || null,
  brand_color: values.brand_color,
  text_color: values.text_color,
  is_active: values.is_active,
  custom_columns: values.custom_columns as unknown as Json,
});

export const buildAppsOverview = (
  apps: AppOverviewSource[],
  orderRows: AppMonthlyOrderRow[],
  assignments: AppEmployeeAssignmentRow[],
): AppData[] => {
  const statsMap = new Map<string, { ordersCount: number }>();
  const employeeIdsByApp = new Map<string, Set<string>>();
  const employeeIdsWithOrdersByApp = new Map<string, Set<string>>();

  orderRows.forEach((row) => {
    if (!row.app_id) return;

    const current = statsMap.get(row.app_id) ?? {
      ordersCount: 0,
    };

    current.ordersCount += row.orders_count ?? 0;
    statsMap.set(row.app_id, current);
    if (!row.employee_id) return;
    const ids = employeeIdsWithOrdersByApp.get(row.app_id) ?? new Set<string>();
    ids.add(row.employee_id);
    employeeIdsWithOrdersByApp.set(row.app_id, ids);
  });

  assignments.forEach((assignment) => {
    if (
      !assignment.app_id
      || !isVisibleEmployee(assignment.employees, employeeIdsWithOrdersByApp.get(assignment.app_id))
    ) return;
    const current = employeeIdsByApp.get(assignment.app_id) ?? new Set<string>();
    current.add(assignment.employee_id);
    employeeIdsByApp.set(assignment.app_id, current);
  });

  return apps.map((app) => {
    const stats = statsMap.get(app.id);

    return {
      id: app.id,
      name: app.name,
      name_en: app.name_en,
      brand_color: app.brand_color,
      text_color: app.text_color,
      is_active: app.is_active,
      is_active_this_month: app.is_active_this_month ?? app.is_active,
      employeeCount: employeeIdsByApp.get(app.id)?.size ?? 0,
      ordersCount: stats?.ordersCount ?? 0,
      work_type: app.work_type ?? null,
      track_hours: app.track_hours ?? false,
      monthly_hours_target: app.monthly_hours_target ?? null,
      default_shift_hours: app.default_shift_hours ?? null,
      logo_url: app.logo_url ?? null,
      custom_columns: normalizeCustomColumns(app.custom_columns),
    };
  });
};

export const getMonthBounds = (monthYear: string, referenceDate = new Date()) => {
  const daysInMonth = getDaysInMonthKey(monthYear);
  const daysPassed = Math.max(1, elapsedDaysInMonth(monthYear, referenceDate));
  return {
    startDate: `${monthYear}-01`,
    endDate: `${monthYear}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
    daysPassed,
  };
};

const isVisibleEmployee = (
  row: AppEmployeeAssignmentRow['employees'],
  employeeIdsWithOrders?: ReadonlySet<string>,
) => {
  if (!row) return false;
  return isEmployeeVisibleInMonth(row, employeeIdsWithOrders);
};

export const buildAppEmployees = ({
  assignments,
  orderRows,
  targetOrders: _targetOrders,
  employeeTargetOrders,
  daysInMonth,
  daysPassed,
}: {
  assignments: AppEmployeeAssignmentRow[];
  orderRows: AppEmployeeOrderRow[];
  targetOrders?: number | null;
  employeeTargetOrders?: number | null;
  daysInMonth: number;
  daysPassed: number;
}): AppEmployee[] => {
  const totalsByEmployee = new Map<string, number>();
  orderRows.forEach((row) => {
    if (!row.employee_id) return;
    totalsByEmployee.set(row.employee_id, (totalsByEmployee.get(row.employee_id) ?? 0) + (row.orders_count ?? 0));
  });

  const employeeIdsWithOrders = new Set(totalsByEmployee.keys());
  const visibleEmployees = assignments
    .map((assignment) => assignment.employees)
    .filter((e): e is NonNullable<typeof e> => e != null && isVisibleEmployee(e, employeeIdsWithOrders));

  const targetShare = employeeTargetOrders ?? null;

  return visibleEmployees.map((employee) => {
    const monthOrders = totalsByEmployee.get(employee.id) ?? 0;
    const projectedMonthEnd = Math.round((monthOrders / daysPassed) * daysInMonth);

    return {
      id: employee?.id,
      name: employee?.name,
      national_id: employee?.national_id ?? null,
      phone: employee?.phone ?? null,
      job_title: employee?.job_title ?? null,
      status: employee?.status,
      monthOrders,
      targetShare,
      projectedMonthEnd,
      onTrack: targetShare == null ? null : projectedMonthEnd >= targetShare * 0.95,
    };
  });
};
