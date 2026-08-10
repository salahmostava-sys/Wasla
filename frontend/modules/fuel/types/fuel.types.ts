import { getErrorMessage } from '@services/serviceError';
import { isAdministrativeJobTitle } from '@modules/salaries/lib/salaryUtils';
import { isEmployeeVisibleInMonth } from '@shared/lib/employeeVisibility';

/* ─── Row Types ──────────────────────────────────────────────── */

export type DailyRow = {
  id: string;
  employee_id: string;
  date: string;
  km_total: number;
  fuel_cost: number;
  notes: string | null;
  employee?: { name: string; personal_photo_url?: string | null };
};

export type MonthlyRow = {
  employee_id: string;
  employee_name: string;
  personal_photo_url?: string | null;
  km_total: number;
  fuel_cost: number;
  orders_count: number;
  vehicle?: { plate_number: string; type: string; brand?: string | null; model?: string | null } | null;
  daily_count: number;
};

export type Employee = { id: string; name: string; personal_photo_url?: string | null; status?: string | null; sponsorship_status?: string | null; probation_end_date?: string | null; job_title?: string | null; vehicle?: { plate_number: string; type: string; brand?: string | null; model?: string | null } | null };
export type AppRow = { id: string; name: string };
export type DailyMileageResponseRow = DailyRow & { employees?: { name: string; personal_photo_url?: string | null } | null };


/* ─── Helper Types ───────────────────────────────────────────── */


export type MonthlyOrderRow = { employee_id: string; orders_count: number };
/** A `daily_orders` row as this page reads it — `app_id` is what scopes a platform tab's counts. */
export type DailyOrderRow = { employee_id: string; app_id: string; date: string; orders_count: number };
export type VehicleAssignmentRow = { employee_id: string; vehicles: { plate_number: string; type: string; brand: string | null; model: string | null } | null };

export type DailyMileageAggSource = {
  employee_id: string;
  km_total: number;
  fuel_cost: number;
  employees?: { name: string; personal_photo_url?: string | null } | null;
};

export type MonthlyAgg = { km: number; fuel: number; count: number; name: string; photo?: string | null };

/* ─── Utility Functions ──────────────────────────────────────── */

export const getErrorMessageOrFallback = (err: unknown, fallback: string): string =>
  getErrorMessage(err, fallback);

export const buildOrdersMap = (rows: MonthlyOrderRow[]): Record<string, number> => {
  const map: Record<string, number> = {};
  rows.forEach((row) => {
    map[row.employee_id] = (map[row.employee_id] || 0) + (Number(row.orders_count) || 0);
  });
  return map;
};

/**
 * Restricts the month's order rows to the selected platform tab.
 *
 * تبويب المنصة يجب أن يقيّد *الطلبات* لا مجرد *من يظهر*. بدون هذا كان المندوب
 * المسجّل على أكثر من منصة تُعرض له طلباته على كل المنصات مجموعةً داخل تبويب منصة
 * واحدة، فتُضخَّم أعمدة الطلبات و«إجمالي الطلبات»، ويهبط «معدل الاستهلاك
 * (ر.س/طلب)» و«متوسط البنزين للطلب» زوراً.
 */
export const filterOrderRowsByPlatform = <T extends { app_id?: string }>(
  rows: T[],
  platformTab: string
): T[] => (platformTab === 'all' ? rows : rows.filter((row) => row.app_id === platformTab));

export const buildVehicleMap = (
  rows: VehicleAssignmentRow[]
): Record<string, { plate_number: string; type: string; brand: string | null; model: string | null }> => {
  const map: Record<string, { plate_number: string; type: string; brand: string | null; model: string | null }> = {};
  rows.forEach((row) => {
    if (map[row.employee_id] || !row.vehicles) return;
    map[row.employee_id] = row.vehicles;
  });
  return map;
};

export const buildMonthlyAggMap = (
  rows: DailyMileageAggSource[],
  employeeIdsOnPlatform: Set<string> | null
): Record<string, MonthlyAgg> => {
  const aggMap: Record<string, MonthlyAgg> = {};
  rows.forEach((row) => {
    if (employeeIdsOnPlatform && !employeeIdsOnPlatform.has(row.employee_id)) return;
    const emp = row.employees;
    if (!aggMap[row.employee_id]) {
      aggMap[row.employee_id] = { km: 0, fuel: 0, count: 0, name: emp?.name ?? '', photo: emp?.personal_photo_url };
    }
    aggMap[row.employee_id].km += Number(row.km_total) || 0;
    aggMap[row.employee_id].fuel += Number(row.fuel_cost) || 0;
    aggMap[row.employee_id].count += 1;
  });
  return aggMap;
};

export const buildEmployeeIndex = (employees: Employee[]): Record<string, Employee> => {
  const index: Record<string, Employee> = {};
  employees.forEach((employee) => { index[employee.id] = employee; });
  return index;
};

export const buildMonthlyRows = (
  aggMap: Record<string, MonthlyAgg>,
  ordersMap: Record<string, number>,
  vehicleMap: Record<string, { plate_number: string; type: string; brand?: string | null; model?: string | null }>,
  allEmployees: Employee[],
  employeeIdsOnPlatform: Set<string> | null,
  activeEmployeeIdsInMonth?: ReadonlySet<string> | null
): MonthlyRow[] => {
  const employeeById = buildEmployeeIndex(allEmployees);
  // يظهر في جدول الشهر المندوب الذي له طلبات فعلية في الشهر المحدد — من ليس له طلبات
  // لا يظهر مهما كانت حالته. ومن سُجّل هروبه/إنهاء خدمته بعد ذلك يبقى ظاهراً في الشهر
  // الذي عمل فيه، بنفس قاعدة `isEmployeeVisibleInMonth` التي تحكم تبويبي البنزين
  // والكيلومترات — القاعدة المطلقة السابقة كانت تُسقطه من الملخص ومن كل الإجماليات
  // بينما بياناته ما زالت معروضة على التبويبين الآخرين.
  const isVisibleEmployeeId = (id: string): boolean => {
    const emp = employeeById[id];
    if (!emp) return false;
    if (isAdministrativeJobTitle(emp.job_title)) return false;
    return isEmployeeVisibleInMonth(emp, activeEmployeeIdsInMonth);
  };
  const visibleEmployeeIds = Object.keys(ordersMap).filter((id) =>
    (ordersMap[id] || 0) > 0
    && isVisibleEmployeeId(id)
    && (!employeeIdsOnPlatform || employeeIdsOnPlatform.has(id))
  );
  return visibleEmployeeIds.map((employeeId) => {
    const agg = aggMap[employeeId];
    const employee = employeeById[employeeId];
    return {
      employee_id: employeeId,
      employee_name: agg?.name || employee?.name || '—',
      personal_photo_url: agg?.photo || employee?.personal_photo_url || null,
      km_total: agg?.km || 0,
      fuel_cost: agg?.fuel || 0,
      orders_count: ordersMap[employeeId] || 0,
      vehicle: vehicleMap[employeeId] || null,
      daily_count: agg?.count || 0,
    };
  }).sort((a, b) => a.employee_name.localeCompare(b.employee_name, 'ar'));
};

export const mapDailyRows = (rows: DailyMileageResponseRow[]): DailyRow[] =>
  rows.map((row) => ({
    ...row,
    employee: row.employees ? { id: row.employee_id, ...row.employees } : undefined,
  }));

/** Restricts the month's mileage rows to the riders on the selected platform tab. */
export const applyDailyFilters = (
  rows: DailyRow[],
  employeeIdsOnPlatform: Set<string> | null
): DailyRow[] => {
  if (!employeeIdsOnPlatform) return rows;
  if (employeeIdsOnPlatform.size === 0) return [];
  return rows.filter((row) => employeeIdsOnPlatform.has(row.employee_id));
};
