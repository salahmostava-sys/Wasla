import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    rpcMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));


import attendanceService from './attendanceService';
import { buildAttendanceDaysMap } from '@modules/salaries/lib/salaryDomain';

describe('attendanceService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockImplementation((table: string) => createQueryBuilder(tableResults[table] ?? { data: null, error: null }));
    rpcMock.mockImplementation((fn: string) => createQueryBuilder(tableResults[fn] ?? { data: null, error: null }));
    resetMockTableResults(tableResults);
  });

  const expectNoDirectEmployeesRead = () => {
    expect(fromMock).not.toHaveBeenCalledWith('employees');
    expect(rpcMock).toHaveBeenCalledWith('get_attendance_employees');
  };

  describe('getDailyAttendanceBase', () => {
    it('returns data successfully', async () => {
      tableResults.get_attendance_employees = { data: [{ id: '1' }], error: null };
      tableResults.apps = { data: [{ id: 'a1' }], error: null };
      tableResults.employee_apps = { data: [{ employee_id: '1', app_id: 'a1' }], error: null };

      const res = await attendanceService.getDailyAttendanceBase();
      expect(res.employees).toHaveLength(1);
      expect(res.apps).toHaveLength(1);
      expect(res.employeeApps).toHaveLength(1);
      expectNoDirectEmployeesRead();
    });

    it('pages the attendance employee projection in a deterministic order', async () => {
      const firstPage = Array.from({ length: 1000 }, (_, index) => ({ id: `employee-${index}`, name: `E${index}` }));
      const pages = [
        { data: firstPage, error: null },
        { data: [{ id: 'employee-1000', name: 'E1000' }], error: null },
      ];
      let pageIndex = 0;
      const orderCalls: unknown[][] = [];
      const projectionBuilder: Record<string, unknown> = {};
      projectionBuilder.order = vi.fn((...args: unknown[]) => { orderCalls.push(args); return projectionBuilder; });
      projectionBuilder.range = vi.fn(() => Promise.resolve(pages[pageIndex++]));
      rpcMock.mockImplementation(() => projectionBuilder);

      const res = await attendanceService.getDailyAttendanceBase();

      expect(res.employees).toHaveLength(1001);
      expect(orderCalls.slice(0, 2)).toEqual([['name'], ['id']]);
      expect(projectionBuilder.range).toHaveBeenNthCalledWith(1, 0, 999);
      expect(projectionBuilder.range).toHaveBeenNthCalledWith(2, 1000, 1999);
      expectNoDirectEmployeesRead();
    });

    it('orders employee_apps by a unique column before ranging over it', async () => {
      // Regression: this paginated with .range() and NO ORDER BY at all, so
      // Postgres had no stable row order between two page queries and a row
      // could be skipped by both pages instead of returned once.
      tableResults.get_attendance_employees = { data: [], error: null };
      tableResults.apps = { data: [], error: null };
      const orderCalls: unknown[][] = [];
      const employeeAppsBuilder = {
        select: vi.fn().mockReturnThis(),
        order: vi.fn((...args: unknown[]) => { orderCalls.push(args); return employeeAppsBuilder; }),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      fromMock.mockImplementation((table: string) => {
        if (table === 'employee_apps') return employeeAppsBuilder;
        return createQueryBuilder(tableResults[table] ?? { data: null, error: null });
      });

      await attendanceService.getDailyAttendanceBase();

      expect(orderCalls).toEqual([['id']]);
    });

    it('throws if the attendance employee projection fails, without falling back to the employees table', async () => {
      tableResults.get_attendance_employees = { data: null, error: new Error('Attendance view permission is required') };

      await expect(attendanceService.getDailyAttendanceBase()).rejects.toThrow('Attendance view permission is required');
      expect(fromMock).not.toHaveBeenCalledWith('employees');
    });

    it('throws if apps query fails', async () => {
      tableResults.get_attendance_employees = { data: [], error: null };
      tableResults.apps = { data: null, error: new Error('apps error') };
      tableResults.employee_apps = { data: [], error: null };

      await expect(attendanceService.getDailyAttendanceBase()).rejects.toThrow('apps error');
    });

    it('throws if employeeApps query fails', async () => {
      tableResults.get_attendance_employees = { data: [], error: null };
      tableResults.apps = { data: [], error: null };
      tableResults.employee_apps = { data: null, error: new Error('ea error') };

      await expect(attendanceService.getDailyAttendanceBase()).rejects.toThrow('ea error');
    });
  });

  describe('getDailyAttendanceRecords', () => {
    it('returns records', async () => {
      tableResults.attendance = { data: [{ id: '1' }], error: null };
      const res = await attendanceService.getDailyAttendanceRecords('2026-04-01');
      expect(res).toEqual([{ id: '1' }]);
    });

    it('throws on error', async () => {
      tableResults.attendance = { data: null, error: new Error('err') };
      await expect(attendanceService.getDailyAttendanceRecords('2026-04-01')).rejects.toThrow('err');
    });
  });

  describe('checkIn', () => {
    it('returns check-in result', async () => {
      rpcMock.mockResolvedValue({ data: { success: true }, error: null });
      const res = await attendanceService.checkIn('emp-1');
      expect(res).toEqual({ success: true });
    });

    it('throws on error', async () => {
      rpcMock.mockResolvedValue({ data: null, error: new Error('checkin err') });
      await expect(attendanceService.checkIn('emp-1')).rejects.toThrow('checkin err');
    });
  });

  describe('checkOut', () => {
    it('returns check-out result', async () => {
      rpcMock.mockResolvedValue({ data: { success: true }, error: null });
      const res = await attendanceService.checkOut('emp-1');
      expect(res).toEqual({ success: true });
    });

    it('throws on error', async () => {
      rpcMock.mockResolvedValue({ data: null, error: new Error('checkout err') });
      await expect(attendanceService.checkOut('emp-1')).rejects.toThrow('checkout err');
    });
  });

  describe('getAttendanceStatusRange', () => {
    it('returns attendance rows on success', async () => {
      tableResults.attendance = {
        data: [{ date: '2026-03-01', status: 'present' }, { date: '2026-03-02', status: 'absent' }],
        error: null,
      };
      const rows = await attendanceService.getAttendanceStatusRange('2026-03-01', '2026-03-31');
      expect(rows).toHaveLength(2);
      expect(rows[0].status).toBe('present');
    });

    it('throws when query fails', async () => {
      tableResults.attendance = { data: null, error: new Error('query failed') };
      await expect(attendanceService.getAttendanceStatusRange('2026-03-01', '2026-03-31'))
        .rejects.toThrow('query failed');
    });
  });

  describe('getActiveEmployeesCount', () => {
    it('returns count of visible active employees', async () => {
      const calls: Array<[string, unknown[]]> = [];
      rpcMock.mockImplementation(() => createQueryBuilder(
        { data: [{ id: '1', status: 'active', sponsorship_status: 'sponsored', probation_end_date: null }], error: null },
        (method, args) => calls.push([method, args]),
      ));
      const count = await attendanceService.getActiveEmployeesCount();
      expect(count).toBe(1);
      expect(calls).toEqual([
        ['eq', ['status', 'active']],
        ['order', ['id']],
        ['range', [0, 999]],
      ]);
      expectNoDirectEmployeesRead();
    });

    it('throws on error', async () => {
      tableResults.get_attendance_employees = { data: null, error: new Error('emp error') };
      await expect(attendanceService.getActiveEmployeesCount()).rejects.toThrow('emp error');
    });
  });

  describe('upsertDailyAttendance', () => {
    it('upserts data successfully', async () => {
      tableResults.attendance = { data: null, error: null }; // upsert returns no error
      await attendanceService.upsertDailyAttendance({
        employee_id: 'e1', date: '2026-04-01', status: 'present', check_in: null, check_out: null, note: null
      });
      expect(fromMock).toHaveBeenCalledWith('attendance');
    });

    it('throws on error', async () => {
      // the createQueryBuilder handles upsert returning this builder, and resolving with the error
      tableResults.attendance = { data: null, error: new Error('upsert err') };
      await expect(attendanceService.upsertDailyAttendance({
        employee_id: 'e1', date: '2026-04-01', status: 'present', check_in: null, check_out: null, note: null
      })).rejects.toThrow('upsert err');
    });
  });

  describe('getMonthlyEmployeesAndAttendance', () => {
    it('returns formatted data', async () => {
      tableResults.get_attendance_employees = { data: [{ id: 'e1', status: 'active', sponsorship_status: 'sponsored', probation_end_date: null }], error: null };
      tableResults.attendance = { data: [{ employee_id: 'e1', status: 'present' }], error: null };

      const res = await attendanceService.getMonthlyEmployeesAndAttendance('2026-04-01', '2026-04-30');
      expect(res.employees).toHaveLength(1);
      expect(res.attendanceRows).toHaveLength(1);
      expectNoDirectEmployeesRead();
    });

    it('loads every attendance page after the Supabase row limit', async () => {
      tableResults.get_attendance_employees = { data: [], error: null };
      tableResults.daily_orders = { data: [], error: null };
      tableResults.apps = { data: [], error: null };
      tableResults.employee_apps = { data: [], error: null };

      const firstPage = Array.from({ length: 1000 }, (_, index) => ({
        employee_id: `employee-${index}`,
        date: '2026-04-01',
        status: 'present',
      }));
      const secondPage = [
        { employee_id: 'employee-1000', date: '2026-04-02', status: 'present' },
        { employee_id: 'employee-1001', date: '2026-04-03', status: 'late' },
      ];
      const pages = [
        { data: firstPage, error: null },
        { data: secondPage, error: null },
      ];
      let pageIndex = 0;
      const attendanceBuilder: Record<string, unknown> = {};
      const chain = () => attendanceBuilder;
      attendanceBuilder.select = vi.fn(chain);
      attendanceBuilder.gte = vi.fn(chain);
      attendanceBuilder.lte = vi.fn(chain);
      attendanceBuilder.order = vi.fn(chain);
      attendanceBuilder.range = vi.fn(() => Promise.resolve(pages[pageIndex++]));
      attendanceBuilder.then = (
        onFulfilled: (value: (typeof pages)[number]) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(pages[0]).then(onFulfilled, onRejected);

      fromMock.mockImplementation((table: string) => {
        if (table === 'attendance') return attendanceBuilder;
        return createQueryBuilder(tableResults[table] ?? { data: null, error: null });
      });

      const res = await attendanceService.getMonthlyEmployeesAndAttendance('2026-04-01', '2026-04-30');

      expect(res.attendanceRows).toHaveLength(1002);
      expect(attendanceBuilder.order).toHaveBeenCalledWith('id');
      expect(attendanceBuilder.range).toHaveBeenNthCalledWith(1, 0, 999);
      expect(attendanceBuilder.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    });

    it('throws if employees query fails', async () => {
      tableResults.get_attendance_employees = { data: null, error: new Error('emp err') };
      tableResults.attendance = { data: [], error: null };

      await expect(attendanceService.getMonthlyEmployeesAndAttendance('2026-04-01', '2026-04-30')).rejects.toThrow('emp err');
    });

    it('throws if attendance query fails', async () => {
      tableResults.get_attendance_employees = { data: [], error: null };
      tableResults.attendance = { data: null, error: new Error('att err') };

      await expect(attendanceService.getMonthlyEmployeesAndAttendance('2026-04-01', '2026-04-30')).rejects.toThrow('att err');
    });
  });

  describe('getAttendanceByMonth', () => {
    it('throws on invalid format', async () => {
      await expect(attendanceService.getAttendanceByMonth('invalid')).rejects.toThrow('Invalid monthYear format. Expected YYYY-MM');
    });

    it('returns data', async () => {
      tableResults.attendance = { data: [{ employee_id: 'e1', status: 'present' }], error: null };
      const res = await attendanceService.getAttendanceByMonth('2026-04');
      expect(res).toEqual([{ employee_id: 'e1', status: 'present' }]);
    });

    it('queries through the last day of the month, also in Saudi time', async () => {
      const originalTz = process.env.TZ;
      process.env.TZ = 'Asia/Riyadh';
      try {
        const lte = vi.fn();
        const builder: Record<string, unknown> = {};
        const chain = () => builder;
        builder.select = vi.fn(chain);
        builder.gte = vi.fn(chain);
        builder.lte = vi.fn((...args: unknown[]) => { lte(...args); return builder; });
        builder.in = vi.fn(chain);
        builder.order = vi.fn(chain);
        builder.range = vi.fn().mockResolvedValue({ data: [], error: null });
        fromMock.mockImplementation(() => builder as never);
        await attendanceService.getAttendanceByMonth('2026-10');
        expect(lte).toHaveBeenCalledWith('date', '2026-10-31');
      } finally {
        process.env.TZ = originalTz;
      }
    });

    it('includes attendance after row 1000 in payroll work days', async () => {
      const firstPage = Array.from({ length: 1000 }, (_, index) => ({
        employee_id: `employee-${index}`,
        date: '2026-04-01',
        status: 'present',
      }));
      const secondPage = [
        { employee_id: 'employee-1000', date: '2026-04-02', status: 'present' },
        { employee_id: 'employee-1001', date: '2026-04-03', status: 'late' },
      ];
      const pages = [
        { data: firstPage, error: null },
        { data: secondPage, error: null },
      ];
      let pageIndex = 0;
      const attendanceBuilder: Record<string, unknown> = {};
      const chain = () => attendanceBuilder;
      attendanceBuilder.select = vi.fn(chain);
      attendanceBuilder.gte = vi.fn(chain);
      attendanceBuilder.lte = vi.fn(chain);
      attendanceBuilder.in = vi.fn(chain);
      attendanceBuilder.order = vi.fn(chain);
      attendanceBuilder.range = vi.fn(() => Promise.resolve(pages[pageIndex++]));
      attendanceBuilder.then = (
        onFulfilled: (page: (typeof pages)[number]) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(pages[0]).then(onFulfilled, onRejected);
      fromMock.mockReturnValue(attendanceBuilder);

      const rows = await attendanceService.getAttendanceByMonth('2026-04');
      const workDays = buildAttendanceDaysMap(rows);

      expect(rows).toHaveLength(1002);
      expect(workDays['employee-1000']).toBe(1);
      expect(workDays['employee-1001']).toBe(1);
      expect(attendanceBuilder.order).toHaveBeenCalledWith('id', { ascending: true });
      expect(attendanceBuilder.range).toHaveBeenNthCalledWith(1, 0, 999);
      expect(attendanceBuilder.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    });

    it('throws on error', async () => {
      tableResults.attendance = { data: null, error: new Error('att error') };
      await expect(attendanceService.getAttendanceByMonth('2026-04')).rejects.toThrow('att error');
    });
  });

  describe('getAttendanceByEmployeeMonth', () => {
    it('throws on invalid employeeId', async () => {
      await expect(attendanceService.getAttendanceByEmployeeMonth('not-uuid', '2026-04')).rejects.toThrow('Invalid employeeId format');
    });

    it('throws on invalid monthYear', async () => {
      await expect(attendanceService.getAttendanceByEmployeeMonth('12345678-1234-1234-1234-1234567890ab', 'invalid')).rejects.toThrow('Invalid monthYear format. Expected YYYY-MM');
    });

    it('returns data', async () => {
      tableResults.attendance = { data: [{ id: '1' }], error: null };
      const res = await attendanceService.getAttendanceByEmployeeMonth('12345678-1234-1234-1234-1234567890ab', '2026-04');
      expect(res).toEqual([{ id: '1' }]);
    });

    it('throws on error', async () => {
      tableResults.attendance = { data: null, error: new Error('att error') };
      await expect(attendanceService.getAttendanceByEmployeeMonth('12345678-1234-1234-1234-1234567890ab', '2026-04')).rejects.toThrow('att error');
    });
  });

  describe('getStatusConfigs', () => {
    it('returns configs', async () => {
      tableResults.attendance_status_configs = { data: [{ id: '1', name: 'cfg', color: '#fff' }], error: null };
      const res = await attendanceService.getStatusConfigs();
      expect(res).toEqual([{ id: '1', name: 'cfg', color: '#fff' }]);
    });

    it('throws on error', async () => {
      tableResults.attendance_status_configs = { data: null, error: new Error('cfg error') };
      await expect(attendanceService.getStatusConfigs()).rejects.toThrow('cfg error');
    });
  });

  describe('addStatusConfig', () => {
    it('inserts successfully', async () => {
      tableResults.attendance_status_configs = { data: null, error: null };
      await attendanceService.addStatusConfig('test cfg');
      expect(fromMock).toHaveBeenCalledWith('attendance_status_configs');
    });

    it('throws on error', async () => {
      tableResults.attendance_status_configs = { data: null, error: new Error('cfg error') };
      await expect(attendanceService.addStatusConfig('test cfg')).rejects.toThrow('cfg error');
    });
  });

  describe('importAttendanceStatuses', () => {
    it('preserves existing check-in, check-out and note while importing a status', async () => {
      const upsert = vi.fn().mockResolvedValue({ error: null });
      fromMock.mockImplementation((table: string) => table === 'attendance' ? {
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [{ employee_id: 'emp-1', date: '2026-07-01', check_in: '09:00', check_out: '17:00', note: 'kept' }], error: null }),
        upsert,
      } : createQueryBuilder({ data: null, error: null }));
      await attendanceService.importAttendanceStatuses([{ employee_id: 'emp-1', date: '2026-07-01', status: 'absent' }]);
      expect(upsert).toHaveBeenCalledWith([{ employee_id: 'emp-1', date: '2026-07-01', status: 'absent', check_in: '09:00', check_out: '17:00', note: 'kept' }], { onConflict: 'employee_id,date' });
    });

    it('queries every employee and date in bounded lists before preserving imported statuses', async () => {
      const queries: Array<{ employeeIds: string[]; dates: string[] }> = [];
      const upsert = vi.fn().mockResolvedValue({ error: null });
      fromMock.mockImplementation((table: string) => {
        if (table !== 'attendance') return createQueryBuilder({ data: null, error: null });
        const query = { employeeIds: [] as string[], dates: [] as string[] };
        return {
          select: vi.fn().mockReturnThis(),
          in(field: string, values: string[]) {
            if (field === 'employee_id') query.employeeIds = values;
            else query.dates = values;
            return this;
          },
          order: vi.fn().mockReturnThis(),
          range: vi.fn().mockImplementation(async () => {
            queries.push(query);
            return { data: query.employeeIds.map(id => ({ employee_id: id, date: query.dates[0], check_in: '09:00', check_out: null, note: id })), error: null };
          }),
          upsert,
        };
      });
      const payloads = Array.from({ length: 205 }, (_, i) => ({ employee_id: `emp-${i}`, date: '2026-07-01', status: 'late' as const }));
      await attendanceService.importAttendanceStatuses(payloads);
      expect(queries).toHaveLength(3);
      expect(queries.flatMap(query => query.employeeIds)).toEqual(payloads.map(row => row.employee_id));
      expect(queries.every(query => query.employeeIds.length <= 100 && query.dates.length <= 100)).toBe(true);
      expect(upsert.mock.calls[0][0]).toContainEqual({ ...payloads[204], check_in: '09:00', check_out: null, note: 'emp-204' });

      queries.length = 0;
      const manyDates = Array.from({ length: 205 }, (_, i) => ({
        employee_id: 'one-employee',
        date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
        status: 'late' as const,
      }));
      await attendanceService.importAttendanceStatuses(manyDates);
      expect(queries).toHaveLength(3);
      expect(queries.flatMap(query => query.dates)).toEqual(manyDates.map(row => row.date));
      expect(queries.every(query => query.employeeIds.length <= 100 && query.dates.length <= 100)).toBe(true);
    });
  });

  describe('deleteDailyAttendanceByKeys', () => {
    it('deletes successfully', async () => {
      tableResults.attendance = { data: null, error: null };
      await attendanceService.deleteDailyAttendanceByKeys('emp-1', '2026-04-01');
      expect(fromMock).toHaveBeenCalledWith('attendance');
    });

    it('throws on error', async () => {
      tableResults.attendance = { data: null, error: new Error('delete err') };
      await expect(attendanceService.deleteDailyAttendanceByKeys('emp-1', '2026-04-01')).rejects.toThrow('delete err');
    });
  });
});

type RecordedCall = [method: string, args: unknown[]];

/**
 * Postgrest stand-in that serves `rows` through `.range()` the way the Data API
 * does (one slice per page) and records every chained call into `calls`.
 */
function pagedTable(rows: unknown[], calls: RecordedCall[] = []) {
  let page: unknown[] = rows;
  const builder: Record<string, unknown> = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'then') {
        return (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: page, error: null }).then(onFulfilled, onRejected);
      }
      return (...args: unknown[]) => {
        calls.push([String(prop), args]);
        if (prop === 'range') page = rows.slice(args[0] as number, (args[1] as number) + 1);
        return builder;
      };
    },
  });
  return builder;
}

const idRows = (count: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, index) => ({ id: `row-${index}`, ...extra }));

const callsTo = (calls: RecordedCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

describe('attendanceService paging and parallel reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
  });

  it('getDailyAttendanceBase starts the apps and employee_apps reads without waiting for employees', async () => {
    let releaseEmployees!: () => void;
    const employeesGate = new Promise<void>((resolve) => { releaseEmployees = resolve; });
    const projection: Record<string, unknown> = {};
    projection.order = vi.fn(() => projection);
    projection.range = vi.fn(async () => {
      await employeesGate;
      return { data: [{ id: 'e1', name: 'E1' }], error: null };
    });
    rpcMock.mockImplementation(() => projection);
    fromMock.mockImplementation(() => pagedTable([]));

    const pending = attendanceService.getDailyAttendanceBase();
    await vi.waitFor(() => {
      expect(fromMock).toHaveBeenCalledWith('apps');
      expect(fromMock).toHaveBeenCalledWith('employee_apps');
    });
    releaseEmployees();

    await expect(pending).resolves.toMatchObject({ employees: [{ id: 'e1' }] });
  });

  it('getMonthlyEmployeesAndAttendance pages employees, daily_orders and employee_apps past 1000 rows', async () => {
    const calls: Record<string, RecordedCall[]> = { daily_orders: [], employee_apps: [], employees: [] };
    const employees = Array.from({ length: 1001 }, (_, index) => ({
      id: `e${index}`, name: `E${index}`, status: 'active', sponsorship_status: 'sponsored', probation_end_date: null, job_title: null,
    }));
    rpcMock.mockImplementation(() => pagedTable(employees, calls.employees));
    fromMock.mockImplementation((table: string) => {
      if (table === 'daily_orders') return pagedTable(idRows(1001, { employee_id: 'e1' }), calls.daily_orders);
      if (table === 'employee_apps') return pagedTable(idRows(1001, { employee_id: 'e1', app_id: 'a1' }), calls.employee_apps);
      return pagedTable([]);
    });

    const res = await attendanceService.getMonthlyEmployeesAndAttendance('2026-04-01', '2026-04-30');

    expect(res.employees).toHaveLength(1001);
    expect(res.employeeApps).toHaveLength(1001);
    for (const table of ['daily_orders', 'employee_apps', 'employees']) {
      expect(callsTo(calls[table], 'order')).toContainEqual(['id']);
      expect(callsTo(calls[table], 'range')).toEqual([[0, 999], [1000, 1999]]);
    }
  });
});

describe('attendanceService.getAttendanceForEmployees', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockImplementation((table: string) => createQueryBuilder(tableResults[table] ?? { data: null, error: null }));
    resetMockTableResults(tableResults);
  });

  it('skips the query when there are no riders to check', async () => {
    await expect(attendanceService.getAttendanceForEmployees([], '2026-12-01', '2026-12-08')).resolves.toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('returns employee, date and status marks', async () => {
    tableResults.attendance = {
      data: [{ employee_id: 'e1', date: '2026-12-07', status: 'present' }],
      error: null,
    };
    const calls: Array<[string, unknown[]]> = [];
    fromMock.mockImplementation((table: string) =>
      createQueryBuilder(tableResults[table] ?? { data: null, error: null }, (method, args) => calls.push([method, args])));
    await expect(attendanceService.getAttendanceForEmployees(['e1'], '2026-12-01', '2026-12-08')).resolves.toEqual([
      { employee_id: 'e1', date: '2026-12-07', status: 'present' },
    ]);
    // Only marks that can prove a return, paged so a long late streak is never cut at 1000 rows.
    expect(calls).toContainEqual(['in', ['status', ['present', 'late']]]);
    expect(calls.some(([method]) => method === 'range')).toBe(true);
  });
});
