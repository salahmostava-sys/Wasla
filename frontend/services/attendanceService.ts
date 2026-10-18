import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { filterEmployeesForAttendanceMonth, filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';
import { fetchAllPages } from '@shared/lib/supabaseUtils';

const attendanceService = {
  // eslint-disable-next-line sonarjs/cognitive-complexity
  getDailyAttendanceBase: async () => {
    const PAGE_SIZE = 1000;
    type EmployeeRow = { id: string; name: string; salary_type?: string | null; job_title?: string | null; sponsorship_status: string | null; probation_end_date: string | null; status: string | null };
    const allEmployees: EmployeeRow[] = [];
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from('employees')
        .select('id, name, salary_type, job_title, sponsorship_status, probation_end_date, status')
        .order('name')
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        // Fallback fields on error
        const fallbackRes = await supabase
          .from('employees')
          .select('id, name, sponsorship_status, probation_end_date, status')
          .order('name')
          .range(offset, offset + PAGE_SIZE - 1);
        if (fallbackRes.error) handleSupabaseError(fallbackRes.error, 'attendanceService.getDailyAttendanceBase.employeesFallback');
        const rows = fallbackRes.data ?? [];
        allEmployees.push(...rows);
        if (rows.length < PAGE_SIZE) hasMore = false;
        else offset += PAGE_SIZE;
      } else {
        const rows = data ?? [];
        allEmployees.push(...rows);
        if (rows.length < PAGE_SIZE) hasMore = false;
        else offset += PAGE_SIZE;
      }
    }

    const appsRes = await supabase
      .from('apps')
      .select('id, name, logo_url')
      .eq('is_active', true)
      .order('name');

    type EmployeeAppRow = { employee_id: string; app_id: string };
    const allEmployeeApps: EmployeeAppRow[] = [];
    let appLinksOffset = 0;
    let hasMoreLinks = true;
    while (hasMoreLinks) {
      const { data, error } = await supabase
        .from('employee_apps')
        .select('employee_id, app_id')
        // `id` is a unique tiebreaker so paging is deterministic — without it,
        // Postgres gives no stable row order for OFFSET/LIMIT and a row can be
        // skipped by both pages instead of returned once.
        .order('id')
        .range(appLinksOffset, appLinksOffset + PAGE_SIZE - 1);
      
      if (error) handleSupabaseError(error, 'attendanceService.getDailyAttendanceBase.employeeApps');
      const rows = data ?? [];
      allEmployeeApps.push(...rows);
      if (rows.length < PAGE_SIZE) hasMoreLinks = false;
      else appLinksOffset += PAGE_SIZE;
    }

    const employeeRows = filterOperationallyVisibleEmployees(allEmployees);

    if (appsRes.error) handleSupabaseError(appsRes.error, 'attendanceService.getDailyAttendanceBase.apps');

    return {
      employees: employeeRows,
      apps: appsRes.data ?? [],
      employeeApps: allEmployeeApps,
    };
  },

  getDailyAttendanceRecords: async (date: string) => {
    const { data, error } = await supabase
      .from('attendance')
      .select('id, employee_id, date, status, check_in, check_out, note')
      .eq('date', date);

    if (error) handleSupabaseError(error, 'attendanceService.getDailyAttendanceRecords');
    return data ?? [];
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

  getAttendanceStatusRange: async (from: string, to: string) => {
    const { data, error } = await supabase
      .from('attendance')
      .select('date, status')
      .gte('date', from)
      .lte('date', to);
    if (error) handleSupabaseError(error, 'attendanceService.getAttendanceStatusRange');
    return data ?? [];
  },

  getActiveEmployeesCount: async () => {
    const { data, error } = await supabase
      .from('employees')
      .select('id, sponsorship_status, probation_end_date')
      .eq('status', 'active');
    if (error) handleSupabaseError(error, 'attendanceService.getActiveEmployeesCount');
    return filterOperationallyVisibleEmployees(data ?? []).length;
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
    const [employeesRes, attendanceRows, ordersRes, appsRes, empAppsRes] = await Promise.all([
      // No `.eq('status', 'active')` here on purpose: an employee whose status
      // was flipped when their escape was recorded must still reach the client
      // so filterEmployeesForAttendanceMonth() can keep them for a month they
      // already have attendance in. `status` and `job_title` are selected
      // because that filter needs them to hide everyone else.
      supabase
        .from('employees')
        .select('id, name, national_id, salary_type, base_salary, status, job_title, sponsorship_status, probation_end_date')
        .order('name'),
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
      supabase
        .from('daily_orders')
        .select('employee_id')
        .gte('date', startDate)
        .lte('date', endDate),
      supabase
        .from('apps')
        .select('id, name, logo_url')
        .eq('is_active', true)
        .order('name'),
      supabase
        .from('employee_apps')
        .select('employee_id, app_id'),
    ]);
    if (employeesRes.error) handleSupabaseError(employeesRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.employees');
    if (ordersRes.error) handleSupabaseError(ordersRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.orders');
    if (appsRes.error) handleSupabaseError(appsRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.apps');
    if (empAppsRes.error) handleSupabaseError(empAppsRes.error, 'attendanceService.getMonthlyEmployeesAndAttendance.empApps');
    const employeeIdsWithMonthActivity = new Set<string>();
    for (const row of attendanceRows) employeeIdsWithMonthActivity.add(row.employee_id);
    for (const row of ordersRes.data ?? []) {
      if (row.employee_id) employeeIdsWithMonthActivity.add(row.employee_id);
    }
    return {
      employees: filterEmployeesForAttendanceMonth(
        employeesRes.data ?? [],
        startDate,
        employeeIdsWithMonthActivity,
      ),
      attendanceRows,
      apps: appsRes.data ?? [],
      employeeApps: empAppsRes.data ?? [],
    };
  },

  getAttendanceByMonth: async (monthYear: string) => {
    // Validate monthYear format
    if (!/^\d{4}-\d{2}$/.test(monthYear)) {
      throw new Error('Invalid monthYear format. Expected YYYY-MM');
    }
    
    const [year, month] = monthYear.split('-');
    const from = `${year}-${month}-01`;
    const to = new Date(Number(year), Number(month), 0).toISOString().split('T')[0];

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
    
    const [year, month] = monthYear.split('-');
    const from = `${year}-${month}-01`;
    const to = new Date(Number(year), Number(month), 0).toISOString().split('T')[0];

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
  addStatusConfig: async (name: string, color = '#1f54ad') => {
    const { error } = await supabase
      .from('attendance_status_configs')
      .insert({ name, color });
    if (error) handleSupabaseError(error, 'attendanceService.addStatusConfig');
  },
};

export default attendanceService;
