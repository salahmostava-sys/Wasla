import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';
import { filterEmployeesForAttendanceMonth, filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { monthEndISO } from '@shared/lib/formatters';
import type { AttendanceMark } from '@shared/lib/leaveAbsence';

/** Row of the `get_attendance_employees` projection (no identity, banking or salary columns). */
type AttendanceEmployeeRow = {
  id: string;
  name: string;
  job_title: string | null;
  sponsorship_status: string | null;
  probation_end_date: string | null;
  status: string | null;
};

type AttendanceEmployeesResult = {
  data: AttendanceEmployeeRow[] | null;
  error: { message: string } | null;
};

type AttendanceEmployeesQuery = PromiseLike<AttendanceEmployeesResult> & {
  order: (column: string, options?: { ascending?: boolean }) => AttendanceEmployeesQuery;
  range: (from: number, to: number) => AttendanceEmployeesQuery;
  eq: (column: string, value: string) => AttendanceEmployeesQuery;
};

/**
 * The attendance module reads employees only through this projection (attendance.view);
 * direct `employees` table reads require employees.view.
 */
const attendanceEmployees = () =>
  supabase.rpc('get_attendance_employees' as never) as unknown as AttendanceEmployeesQuery;

/** Reads every page (past PostgREST's 1000-row cap) and reports failures under `context`. */
async function fetchAllPagesOrThrow<T>(
  context: string,
  fetchPage: (offset: number, limit: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  try {
    return await fetchAllPages<T>(async (offset, limit) => await fetchPage(offset, limit));
  } catch (error) {
    handleSupabaseError(error, context);
  }
}

const attendanceService = {
  getDailyAttendanceBase: async () => {
    type EmployeeAppRow = { employee_id: string; app_id: string };
    // The three reads are independent, so run them in parallel instead of
    // one after another.
    const [allEmployees, appsRes, allEmployeeApps] = await Promise.all([
      fetchAllPagesOrThrow<AttendanceEmployeeRow>(
        'attendanceService.getDailyAttendanceBase.employees',
        async (offset, limit) => await attendanceEmployees()
          .order('name')
          // `id` breaks name ties so paging is deterministic.
          .order('id')
          .range(offset, offset + limit - 1),
      ),
      supabase
        .from('apps')
        .select('id, name, logo_url')
        .eq('is_active', true)
        .order('name'),
      fetchAllPagesOrThrow<EmployeeAppRow>(
        'attendanceService.getDailyAttendanceBase.employeeApps',
        async (offset, limit) => await supabase
          .from('employee_apps')
          .select('employee_id, app_id')
          // `id` is a unique tiebreaker so paging is deterministic — without it,
          // Postgres gives no stable row order for OFFSET/LIMIT and a row can be
          // skipped by both pages instead of returned once.
          .order('id')
          .range(offset, offset + limit - 1),
      ),
    ]);

    const employeeRows = filterOperationallyVisibleEmployees(allEmployees);

    if (appsRes.error) handleSupabaseError(appsRes.error, 'attendanceService.getDailyAttendanceBase.apps');

    return {
      employees: employeeRows,
      apps: appsRes.data ?? [],
      employeeApps: allEmployeeApps,
    };
  },

  getDailyAttendanceRecords: (date: string) => {
    return fetchAllPagesOrThrow<{
      id: string;
      employee_id: string;
      date: string;
      status: string;
      check_in: string | null;
      check_out: string | null;
      note: string | null;
    }>(
      'attendanceService.getDailyAttendanceRecords',
      async (offset, limit) => await supabase
        .from('attendance')
        .select('id, employee_id, date, status, check_in, check_out, note')
        .eq('date', date)
        .order('id')
        .range(offset, offset + limit - 1),
    );
  },

  checkIn: async (employeeId: string, checkinAt?: string) => {
    const { data, error } = await supabase.rpc('check_in' as never, {
      p_employee_id: employeeId,
      p_checkin_at: checkinAt ?? new Date().toISOString(),
    } as never);
    if (error) handleSupabaseError(error, 'attendanceService.checkIn');
    return data;
  },

  checkOut: async (employeeId: string, checkoutAt?: string) => {
    const { data, error } = await supabase.rpc('check_out' as never, {
      p_employee_id: employeeId,
      p_checkout_at: checkoutAt ?? new Date().toISOString(),
    } as never);
    if (error) handleSupabaseError(error, 'attendanceService.checkOut');
    return data;
  },

  getAttendanceStatusRange: (from: string, to: string) => {
    return fetchAllPagesOrThrow<{ date: string; status: string }>(
      'attendanceService.getAttendanceStatusRange',
      async (offset, limit) => await supabase
        .from('attendance')
        .select('date, status')
        .gte('date', from)
        .lte('date', to)
        .order('id')
        .range(offset, offset + limit - 1),
    );
  },

  /** حضور مناديب بعينهم في فترة — لتلميح «الحضور سجّله حاضراً بعد موعد عودته». */
  getAttendanceForEmployees: async (
    employeeIds: string[],
    from: string,
    to: string,
  ): Promise<AttendanceMark[]> => {
    if (employeeIds.length === 0) return [];
    // المتأخر لا يُغلق تلقائياً فيتسع المدى: نجلب صفوف الحضور فقط وعلى صفحات.
    return fetchAllPagesOrThrow<AttendanceMark>('attendanceService.getAttendanceForEmployees', (offset, limit) =>
      supabase
        .from('attendance')
        .select('employee_id, date, status')
        .in('employee_id', employeeIds)
        .in('status', ['present', 'late'])
        .gte('date', from)
        .lte('date', to)
        .order('date', { ascending: true })
        .order('employee_id', { ascending: true })
        .range(offset, offset + limit - 1),
    );
  },

  getActiveEmployeesCount: async () => {
    const data = await fetchAllPagesOrThrow<AttendanceEmployeeRow>(
      'attendanceService.getActiveEmployeesCount',
      async (offset, limit) => await attendanceEmployees()
        .eq('status', 'active')
        .order('id')
        .range(offset, offset + limit - 1),
    );
    return filterOperationallyVisibleEmployees(data).length;
  },

  upsertDailyAttendance: async (payload: {
    employee_id: string;
    date: string;
    status: 'present' | 'absent' | 'leave' | 'sick' | 'late';
    check_in: string | null;
    check_out: string | null;
    note: string | null;
  }) => {
    // Keep compatibility with existing grid editor flow.
    // For explicit check-in/out actions, prefer attendanceService.checkIn/checkOut RPCs.
    const { error } = await supabase.from('attendance').upsert([payload], {
      onConflict: 'employee_id,date',
    });
    if (error) handleSupabaseError(error, 'attendanceService.upsertDailyAttendance');
  },

  bulkUpsertDailyAttendance: async (payloads: Array<{
    employee_id: string;
    date: string;
    status: 'present' | 'absent' | 'leave' | 'sick' | 'late';
    check_in: string | null;
    check_out: string | null;
    note: string | null;
  }>) => {
    if (!payloads.length) return;
    const { error } = await supabase.from('attendance').upsert(payloads, {
      onConflict: 'employee_id,date',
    });
    if (error) handleSupabaseError(error, 'attendanceService.bulkUpsertDailyAttendance');
  },

  importAttendanceStatuses: async (payloads: Array<{
    employee_id: string;
    date: string;
    status: 'present' | 'absent' | 'leave' | 'sick' | 'late';
  }>) => {
    if (!payloads.length) return;
    type ExistingStatus = { employee_id: string; date: string; check_in: string | null; check_out: string | null; note: string | null };
    const existing: ExistingStatus[] = [];
    const employeeIds = [...new Set(payloads.map(row => row.employee_id))];
    const dates = [...new Set(payloads.map(row => row.date))];
    const lookupChunkSize = 100;
    for (let employeeOffset = 0; employeeOffset < employeeIds.length; employeeOffset += lookupChunkSize) {
      for (let dateOffset = 0; dateOffset < dates.length; dateOffset += lookupChunkSize) {
        const employees = employeeIds.slice(employeeOffset, employeeOffset + lookupChunkSize);
        const days = dates.slice(dateOffset, dateOffset + lookupChunkSize);
        existing.push(...await fetchAllPages<ExistingStatus>(async (offset, limit) => await supabase.from('attendance')
          .select('employee_id, date, check_in, check_out, note')
          .in('employee_id', employees)
          .in('date', days)
          .order('id')
          .range(offset, offset + limit - 1)));
      }
    }
    const byKey = new Map(existing.map(row => [`${row.employee_id}:${row.date}`, row]));
    const rows = payloads.map(row => ({
      ...row,
      check_in: byKey.get(`${row.employee_id}:${row.date}`)?.check_in ?? null,
      check_out: byKey.get(`${row.employee_id}:${row.date}`)?.check_out ?? null,
      note: byKey.get(`${row.employee_id}:${row.date}`)?.note ?? null,
    }));
    const { error } = await supabase.from('attendance').upsert(rows, { onConflict: 'employee_id,date' });
    if (error) handleSupabaseError(error, 'attendanceService.importAttendanceStatuses');
  },

  deleteDailyAttendance: async (id: string) => {
    const { error } = await supabase.from('attendance').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'attendanceService.deleteDailyAttendance');
  },

  deleteDailyAttendanceByKeys: async (employeeId: string, date: string) => {
    const { error } = await supabase.from('attendance').delete().eq('employee_id', employeeId).eq('date', date);
    if (error) handleSupabaseError(error, 'attendanceService.deleteDailyAttendanceByKeys');
  },


  getMonthlyEmployeesAndAttendance: async (startDate: string, endDate: string) => {
    const monthKey = startDate.slice(0, 7);
    function monthlyOrderIds(data: unknown): string[] | null {
      if (!data || typeof data !== 'object' || !('order_employee_ids' in data)) return null;
      const ids = data.order_employee_ids;
      if (!Array.isArray(ids)) return null;
      return ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
    }

    const fetchMonthlyOrderEmployeeIds = async (): Promise<string[]> => {
      if (/^\d{4}-\d{2}$/.test(monthKey)) {
        const rpcRes = await supabase.rpc('get_monthly_active_employee_ids', { p_month_year: monthKey });
        if (rpcRes.error) {
          if (!isMissingRpcError(rpcRes.error)) {
            handleSupabaseError(rpcRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.orders');
          }
        } else {
          const ids = monthlyOrderIds(rpcRes.data);
          if (ids) return ids;
        }
      }
      const orderRows = await fetchAllPagesOrThrow<{ employee_id: string }>(
        'attendanceService.getMonthlyEmployeesAndAttendance.orders',
        async (offset, limit) => await supabase
          .from('daily_orders')
          .select('employee_id')
          .gte('date', startDate)
          .lte('date', endDate)
          .order('id')
          .range(offset, offset + limit - 1),
      );
      return orderRows.map((row) => row.employee_id).filter(Boolean);
    };

    const [employees, attendanceRows, orderEmployeeIds, appsRes, employeeApps] = await Promise.all([
      // No `.eq('status', 'active')` here on purpose: an employee whose status
      // was flipped when their escape was recorded must still reach the client
      // so filterEmployeesForAttendanceMonth() can keep them for a month they
      // already have attendance in. The projection carries `status` and
      // `job_title` because that filter needs them to hide everyone else.
      fetchAllPagesOrThrow<AttendanceEmployeeRow>(
        'attendanceService.getMonthlyEmployeesAndAttendance.employees',
        async (offset, limit) => await attendanceEmployees()
          .order('name')
          .order('id')
          .range(offset, offset + limit - 1),
      ),
      fetchAllPages<{
        employee_id: string;
        status: string;
        note: string | null;
        date: string;
        check_in: string | null;
        check_out: string | null;
      }>(async (offset, limit) => await supabase
        .from('attendance')
        .select('employee_id, status, note, date, check_in, check_out')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('id')
        .range(offset, offset + limit - 1)),
      fetchMonthlyOrderEmployeeIds(),
      supabase
        .from('apps')
        .select('id, name, logo_url')
        .eq('is_active', true)
        .order('name'),
      fetchAllPagesOrThrow<{ employee_id: string; app_id: string }>(
        'attendanceService.getMonthlyEmployeesAndAttendance.empApps',
        async (offset, limit) => await supabase
          .from('employee_apps')
          .select('employee_id, app_id')
          .order('id')
          .range(offset, offset + limit - 1),
      ),
    ]);
    if (appsRes.error) handleSupabaseError(appsRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.apps');
    const employeeIdsWithMonthActivity = new Set<string>();
    for (const row of attendanceRows) employeeIdsWithMonthActivity.add(row.employee_id);
    for (const employeeId of orderEmployeeIds) {
      employeeIdsWithMonthActivity.add(employeeId);
    }
    return {
      employees: filterEmployeesForAttendanceMonth(
        employees,
        startDate,
        employeeIdsWithMonthActivity,
      ),
      attendanceRows,
      apps: appsRes.data ?? [],
      employeeApps,
    };
  },

  getAttendanceByMonth: async (monthYear: string) => {
    // Validate monthYear format
    if (!/^\d{4}-\d{2}$/.test(monthYear)) {
      throw new Error('Invalid monthYear format. Expected YYYY-MM');
    }
    
    const from = `${monthYear}-01`;
    const to = monthEndISO(monthYear);

    try {
      return await fetchAllPages<{
        employee_id: string;
        date: string;
        status: string;
      }>(async (offset, limit, order) => await supabase
        .from('attendance')
        .select('employee_id, date, status')
        .gte('date', from)
        .lte('date', to)
        .in('status', ['present', 'late'])
        .order(order.column, { ascending: order.ascending })
        .range(offset, offset + limit - 1), {
        order: { column: 'id', ascending: true },
      });
    } catch (error) {
      handleSupabaseError(error, 'attendanceService.getAttendanceByMonth');
    }
  },

  getAttendanceByEmployeeMonth: async (employeeId: string, monthYear: string) => {
    // Validate inputs
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId)) {
      throw new Error('Invalid employeeId format');
    }
    if (!/^\d{4}-\d{2}$/.test(monthYear)) {
      throw new Error('Invalid monthYear format. Expected YYYY-MM');
    }
    
    const from = `${monthYear}-01`;
    const to = monthEndISO(monthYear);

    const { data, error } = await supabase
      .from('attendance')
      .select('id, employee_id, date, status, check_in, check_out, note')
      .eq('employee_id', employeeId)
      .gte('date', from)
      .lte('date', to)
      .order('date', { ascending: true });

    if (error) handleSupabaseError(error, 'attendanceService.getAttendanceByEmployeeMonth');
    return data ?? [];
  },
  /** Fetch custom attendance status configs (e.g. إجازة خاصة). */
  getStatusConfigs: async () => {
    const { data, error } = await supabase
      .from('attendance_status_configs')
      .select('id, name, color')
      .order('created_at');
    if (error) handleSupabaseError(error, 'attendanceService.getStatusConfigs');
    return (data ?? []) as Array<{ id: string; name: string; color: string }>;
  },

  /** Add a new custom attendance status. */
  addStatusConfig: async (name: string, color = '#1e40af') => {
    const { error } = await supabase
      .from('attendance_status_configs')
      .insert({ name, color });
    if (error) handleSupabaseError(error, 'attendanceService.addStatusConfig');
  },
};

export default attendanceService;
