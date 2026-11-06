import { format } from 'date-fns';
import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';

export type MonthlyActiveEmployeeIdsResult = {
  monthKey: string;
  employeeIds: Set<string>;
  orderEmployeeIds: Set<string>;
};

export function toMonthKey(date: Date): string {
  return format(date, 'yyyy-MM');
}

export function monthStartEnd(monthKey: string): { start: string; end: string } {
  const [yearText, monthText] = monthKey.split('-');
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const start = format(new Date(year, monthIndex, 1), 'yyyy-MM-dd');
  const end = format(new Date(year, monthIndex + 1, 0), 'yyyy-MM-dd');
  return { start, end };
}

function toIdSet(value: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(value)) return ids;
  for (const id of value) {
    if (typeof id === 'string' && id) ids.add(id);
  }
  return ids;
}

/**
 * One RPC computes both id sets server-side (20261106100100). Returns null when the
 * RPC is not deployed yet so the caller can fall back to the paged table reads.
 */
async function fetchActiveIdsViaRpc(monthKey: string): Promise<MonthlyActiveEmployeeIdsResult | null> {
  const { data, error } = await supabase.rpc('get_monthly_active_employee_ids', { p_month_year: monthKey });
  if (error) {
    if (isMissingRpcError(error)) return null;
    handleSupabaseError(error, 'employeeActivityService.getMonthlyActiveEmployeeIds.rpc');
  }
  const payload = (data ?? {}) as { employee_ids?: unknown; order_employee_ids?: unknown };
  return {
    monthKey,
    employeeIds: toIdSet(payload.employee_ids),
    orderEmployeeIds: toIdSet(payload.order_employee_ids),
  };
}

export const employeeActivityService = {
  getMonthlyActiveEmployeeIds: async (monthKey: string): Promise<MonthlyActiveEmployeeIdsResult> => {
    // Derived first: a malformed key throws a RangeError before any request.
    const { start, end } = monthStartEnd(monthKey);

    const viaRpc = await fetchActiveIdsViaRpc(monthKey);
    if (viaRpc) return viaRpc;

    // Fallback while the RPC migration is not applied: page the four month tables.

    const PAGE_SIZE = 1000;

    type IdPage = { data: { employee_id: string }[] | null; error: unknown };
    const fetchAllIds = async (
      label: string,
      fetchPage: (offset: number, limit: number) => Promise<IdPage>,
    ) => {
      const allRows: { employee_id: string }[] = [];
      let offset = 0;
      let hasMore = true;
      while (hasMore) {
        const { data, error } = await fetchPage(offset, PAGE_SIZE);
        if (error) handleSupabaseError(error, `employeeActivityService.getMonthlyActiveEmployeeIds.${label}`);
        const rows = data ?? [];
        allRows.push(...rows);
        hasMore = rows.length === PAGE_SIZE;
        offset += PAGE_SIZE;
      }
      return allRows;
    };

    // Every page is ordered by `id` (each table's primary key) so paging is
    // deterministic — without it, Postgres gives no stable row order for
    // OFFSET/LIMIT and a row can be skipped by both pages instead of counted once.
    const [ordersData, shiftsData, attendanceData, salariesData] = await Promise.all([
      fetchAllIds('daily_orders', async (offset, limit) => await supabase.from('daily_orders').select('employee_id').gte('date', start).lte('date', end).order('id').range(offset, offset + limit - 1)),
      fetchAllIds('daily_shifts', async (offset, limit) => await supabase.from('daily_shifts').select('employee_id').gte('date', start).lte('date', end).order('id').range(offset, offset + limit - 1)),
      fetchAllIds('attendance', async (offset, limit) => await supabase.from('attendance').select('employee_id').gte('date', start).lte('date', end).order('id').range(offset, offset + limit - 1)),
      fetchAllIds('salary_records', async (offset, limit) => await supabase.from('salary_records').select('employee_id').eq('month_year', monthKey).order('id').range(offset, offset + limit - 1)),
    ]);

    const employeeIds = new Set<string>();
    const orderEmployeeIds = new Set<string>();

    ordersData.forEach((row) => {
      if (!row.employee_id) return;
      employeeIds.add(row.employee_id);
      orderEmployeeIds.add(row.employee_id);
    });

    shiftsData.forEach((row) => {
      if (row.employee_id) employeeIds.add(row.employee_id);
    });

    attendanceData.forEach((row) => {
      if (row.employee_id) employeeIds.add(row.employee_id);
    });

    salariesData.forEach((row) => {
      if (row.employee_id) employeeIds.add(row.employee_id);
    });

    return {
      monthKey,
      employeeIds,
      orderEmployeeIds,
    };
  },
};
