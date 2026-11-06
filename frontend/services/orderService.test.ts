import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, upsertMock, rpcMock, tableResults, getUserMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, any> = {};
  const upsertMockLocal = vi.fn();
  const getUserMockLocal = vi.fn();
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => {
      const result = tableResultsLocal[table] ?? { data: null, error: null };
      const queryBuilder: any = Promise.resolve(result);
      queryBuilder.select = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.or = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.eq = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.in = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.gte = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.lte = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.order = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.limit = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.range = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.ilike = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.delete = vi.fn().mockReturnValue(queryBuilder);
      queryBuilder.maybeSingle = vi.fn().mockResolvedValue(result);
      queryBuilder.single = vi.fn().mockResolvedValue(result);
      queryBuilder.upsert = vi.fn((...args: any[]) => {
        const val = upsertMockLocal(...args);
        if (val !== undefined) {
           if (val instanceof Promise) {
             const prom = val as any;
             prom.select = () => prom;
             prom.single = () => prom;
             return prom;
           }
           return val;
        }
        return queryBuilder;
      });
      return queryBuilder;
    }),
    upsertMock: upsertMockLocal,
    rpcMock: vi.fn(),
    getUserMock: getUserMockLocal,
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    auth: {
      getUser: (...args: any[]) => getUserMock(...args),
    },
  },
}));


import { orderService, type DailyOrderUpsertRow } from './orderService';

describe('orderService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(tableResults)) delete tableResults[k];
    rpcMock.mockResolvedValue({ data: null, error: null });
    // Provide an authenticated user by default so lockMonth tests work
    getUserMock.mockResolvedValue({ data: { user: { id: 'user1' } }, error: null });
  });

  describe('bulkUpsert and replaceMonthData', () => {
    beforeEach(() => {
      rpcMock.mockResolvedValue({ data: null, error: { message: 'Could not find the function public.replace_daily_orders_month_rpc' } });
    });

    it('falls back to row-by-row saves when a chunk fails so valid rows are not lost', async () => {
      const rows: DailyOrderUpsertRow[] = [
        { employee_id: 'emp-1', app_id: 'app-1', date: '2026-04-01', orders_count: 12 },
        { employee_id: 'emp-2', app_id: 'app-1', date: '2026-04-01', orders_count: 8 },
      ];

      upsertMock
        .mockResolvedValueOnce({
          error: {
            message: 'chunk failed',
            code: '23503',
            details: 'foreign key violation',
            hint: null,
          },
        })
        .mockResolvedValueOnce({ error: null })
        .mockResolvedValueOnce({ error: { message: 'employee not found' } });

      const result = await orderService.bulkUpsert(rows, 2);

      expect(result.saved).toBe(1);
      expect(result.failed).toEqual([
        {
          row: rows[1],
          error: 'employee not found',
        },
      ]);
      expect(fromMock).toHaveBeenCalled();
      expect(upsertMock).toHaveBeenNthCalledWith(1, rows, { onConflict: 'employee_id,app_id,date' });
      expect(upsertMock).toHaveBeenNthCalledWith(2, [rows[0]], { onConflict: 'employee_id,app_id,date' });
      expect(upsertMock).toHaveBeenNthCalledWith(3, [rows[1]], { onConflict: 'employee_id,app_id,date' });
    });

    it('uses the transactional month replacement rpc when available', async () => {
      const rows: DailyOrderUpsertRow[] = [
        { employee_id: 'emp-1', app_id: 'app-1', date: '2026-04-01', orders_count: 12 },
      ];

      rpcMock.mockReset();
      rpcMock.mockResolvedValueOnce({
        data: [{ batch_id: 'batch-1', saved_rows: 1, failed_rows: 0 }],
        error: null,
      });

      const result = await orderService.replaceMonthData('2026-04', rows, 200, {
        sourceType: 'excel',
        fileName: 'orders.xlsx',
        targetAppId: 'app-1',
      });

      expect(rpcMock).toHaveBeenCalledWith('replace_daily_orders_month_rpc', {
        p_month_year: '2026-04',
        p_rows: rows,
        p_source_type: 'excel',
        p_file_name: 'orders.xlsx',
        p_target_app_id: 'app-1',
      });
      expect(result).toEqual({
        saved: 1,
        failed: [],
        batchId: 'batch-1',
      });
    });
  });



  describe('getMonthPaged', () => {
    it('returns paged result', async () => {
      tableResults.daily_orders = { data: [{ id: '1' }], count: 1 };
      const res = await orderService.getMonthPaged({ monthYear: '2024-01', page: 1, pageSize: 10, filters: { appIds: ['a1'], branch: 'makkah', search: 'test' } });
      expect(res.rows).toHaveLength(1);
      expect(res.total).toBe(1);
    });
  });

  describe('upsert', () => {
    it('upserts a single record', async () => {
      tableResults.daily_orders = { data: { id: '1' } };
      upsertMock.mockReturnValueOnce({ select: () => ({ single: () => Promise.resolve(tableResults.daily_orders) }) });
      const res = await orderService.upsert('e1', '2024-01-01', 'a1', 5);
      expect(res).toEqual({ id: '1' });
    });
  });

  describe('delete', () => {
    it('completes without error on success', async () => {
      tableResults.daily_orders = { data: null };
      await expect(orderService.delete('1')).resolves.toBeUndefined();
    });
    it('throws formatted error on failure', async () => {
      tableResults.daily_orders = { data: null, error: new Error('delete blocked') };
      await expect(orderService.delete('1')).rejects.toThrow('delete blocked');
    });
  });

  describe('getTotalByEmployee', () => {
    it('returns total', async () => {
      tableResults.daily_orders = { data: [{ orders_count: 5 }, { orders_count: 3 }] };
      const res = await orderService.getTotalByEmployee('e1', '2024-01');
      expect(res).toBe(8);
    });
  });



  describe('getMonthLockStatus', () => {
    it('returns true if locked', async () => {
      tableResults.locked_months = { data: { month_year: '2024-01' } };
      const res = await orderService.getMonthLockStatus('2024-01');
      expect(res.locked).toBe(true);
    });
    it('returns false if not locked', async () => {
      tableResults.locked_months = { data: null };
      const res = await orderService.getMonthLockStatus('2024-01');
      expect(res.locked).toBe(false);
    });
  });

  describe('lockMonth', () => {
    it('completes without error when authenticated', async () => {
      tableResults.locked_months = { data: null };
      await expect(orderService.lockMonth('2024-01')).resolves.toBeUndefined();
    });
  });

  describe('unlockMonth', () => {
    it('completes without error', async () => {
      tableResults.locked_months = { data: null };
      await expect(orderService.unlockMonth('2024-01')).resolves.toBeUndefined();
    });
  });

  describe('month locking', () => {
    it('getMonthLockStatus', async () => {
      tableResults['locked_months'] = { data: { id: 1 }, error: null };
      const res = await orderService.getMonthLockStatus('2026-03');
      expect(res).toEqual({ locked: true });
      
      tableResults['locked_months'] = { data: null, error: null };
      const res2 = await orderService.getMonthLockStatus('2026-04');
      expect(res2).toEqual({ locked: false });
    });

    it('lockMonth', async () => {
      tableResults['locked_months'] = { data: null, error: null };
      await orderService.lockMonth('2026-03');
      expect(fromMock).toHaveBeenCalledWith('locked_months');
    });

    it('unlockMonth', async () => {
      tableResults['locked_months'] = { data: null, error: null };
      await orderService.unlockMonth('2026-03');
      expect(fromMock).toHaveBeenCalledWith('locked_months');
    });
  });

  describe('fetch helpers', () => {
    it('getOrdersByEmployeeMonth', async () => {
      tableResults['daily_orders'] = { data: [{ id: 1 }], error: null };
      const res = await orderService.getOrdersByEmployeeMonth('emp1', '2026-03');
      expect(res).toEqual([{ id: 1 }]);
    });

    it('getActiveApps', async () => {
      tableResults['apps'] = { data: [{ id: 'app1', name: 'App 1', is_active: true }], error: null };
      const res = await orderService.getActiveApps('2026-10');
      expect(res).toMatchObject([{ id: 'app1', name: 'App 1' }]);
    });

    it('includes a hybrid app enabled for the month and excludes monthly-disabled apps', async () => {
      tableResults.apps = { data: [
        { id: 'hybrid', name: 'Hybrid', is_active: false, work_type: 'hybrid' },
        { id: 'disabled', name: 'Disabled', is_active: true, work_type: 'orders' },
        { id: 'default-active', name: 'Active', is_active: true, work_type: 'orders' },
        { id: 'default-inactive', name: 'Inactive', is_active: false, work_type: 'orders' },
      ], error: null };
      tableResults.app_monthly_activations = { data: [
        { app_id: 'hybrid', is_active: true },
        { app_id: 'disabled', is_active: false },
      ], error: null };

      const apps = await orderService.getActiveApps('2026-10');

      expect(apps.map((app) => app.id)).toEqual(['hybrid', 'default-active']);
      expect(apps[0].work_type).toBe('hybrid');
    });

    it('throws when getActiveApps fails', async () => {
      tableResults['apps'] = { data: null, error: new Error('getActiveApps failed') };
      await expect(orderService.getActiveApps('2026-10')).rejects.toThrow('getActiveApps failed');
    });

    it('getEmployeeAppAssignments', async () => {
      tableResults['employee_apps'] = { data: [{ employee_id: 'emp1', app_id: 'app1' }], error: null };
      const res = await orderService.getEmployeeAppAssignments();
      expect(res).toEqual([{ employee_id: 'emp1', app_id: 'app1' }]);
    });

    it('throws when getEmployeeAppAssignments fails', async () => {
      tableResults['employee_apps'] = { data: null, error: new Error('getEmployeeAppAssignments failed') };
      await expect(orderService.getEmployeeAppAssignments()).rejects.toThrow('getEmployeeAppAssignments failed');
    });

    it('getSalaryContextOrdersByMonth', async () => {
      tableResults['daily_orders'] = { data: [{ employee_id: '1', app_id: '2', orders_count: 5 }], error: null };
      const res = await orderService.getSalaryContextOrdersByMonth('2026-03');
      expect(res).toHaveLength(1);
    });

    it('orders getSalaryContextOrdersByMonth by a unique column, not just employee_id', async () => {
      // Regression: employee_id alone is not unique (many rows per employee
      // per month), so pagination could skip or duplicate an order-count row
      // that feeds directly into net salary.
      tableResults['daily_orders'] = { data: [], error: null };
      await orderService.getSalaryContextOrdersByMonth('2026-03');
      const builder = fromMock.mock.results[fromMock.mock.results.length - 1].value;
      expect(builder.order).toHaveBeenNthCalledWith(1, 'employee_id');
      expect(builder.order).toHaveBeenNthCalledWith(2, 'id');
    });

    it('orders getMonthlyOrders by date, employee_id and a unique tiebreaker', async () => {
      // Regression: an employee working several apps the same day ties on
      // (date, employee_id); id breaks the tie so paging stays deterministic.
      tableResults['daily_orders'] = { data: [], error: null };
      await orderService.getMonthlyOrders('2026-03-01', '2026-03-31');
      const builder = fromMock.mock.results[fromMock.mock.results.length - 1].value;
      expect(builder.order).toHaveBeenNthCalledWith(1, 'date');
      expect(builder.order).toHaveBeenNthCalledWith(2, 'employee_id');
      expect(builder.order).toHaveBeenNthCalledWith(3, 'id');
    });

    it('getByMonth', async () => {
      tableResults['daily_orders'] = { data: [{ id: 1 }], error: null };
      const res = await orderService.getByMonth('2026-03', { employeeId: 'emp1' });
      expect(res).toHaveLength(1);
    });

    it('getAppTargets', async () => {
      tableResults['app_targets'] = { data: [{ app_id: 'app1', target_value: 100 }], error: null };
      const res = await orderService.getAppTargets('2026-03');
      expect(res[0].app_id).toBe('app1');
    });

    it('getBaseEmployees', async () => {
      tableResults['employees'] = { data: [{ id: 'emp1' }], error: null };
      const res = await orderService.getBaseEmployees();
      expect(res).toHaveLength(1);
    });

    it('orders getBaseEmployees by name and a unique tiebreaker', async () => {
      // Regression: two employees can share a name; id breaks the tie so
      // paging is deterministic instead of silently dropping a rider from
      // the Telegram notification send.
      tableResults['employees'] = { data: [], error: null };
      await orderService.getBaseEmployees();
      const builder = fromMock.mock.results[fromMock.mock.results.length - 1].value;
      expect(builder.order).toHaveBeenNthCalledWith(1, 'name');
      expect(builder.order).toHaveBeenNthCalledWith(2, 'id');
    });

    it('delete', async () => {
      tableResults['daily_orders'] = { data: null, error: null };
      await orderService.delete('ord1');
      expect(fromMock).toHaveBeenCalledWith('daily_orders');
    });
  });

  describe('deleteDailyOrders batching', () => {
    const key = { employeeId: '11111111-1111-4111-8111-111111111111', appId: '22222222-2222-4222-8222-222222222222', date: '2026-10-03' };
    it('deletes 100 exact keys in five bounded requests', async () => {
      await orderService.deleteDailyOrders(Array.from({ length: 100 }, (_, i) => ({ ...key, employeeId: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}` })));
      expect(fromMock).toHaveBeenCalledTimes(5);
      const builder = fromMock.mock.results[0].value;
      expect(builder.or).toHaveBeenCalledWith(expect.stringContaining(`and(employee_id.eq.11111111-1111-4111-8111-000000000000,app_id.eq.${key.appId},date.eq.${key.date})`));
    });
    it('rejects malformed keys before sending any deletion', async () => {
      await expect(orderService.deleteDailyOrders([key, { ...key, appId: 'x),date.gt.2000-01-01' }])).rejects.toThrow();
      expect(fromMock).not.toHaveBeenCalled();
    });
    it('stops after a failed batch', async () => {
      tableResults.daily_orders = { data: null, error: new Error('denied') };
      await expect(orderService.deleteDailyOrders(Array.from({ length: 21 }, () => key))).rejects.toThrow('denied');
      expect(fromMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('getBaseEmployees looping', () => {
    it('loops when rows.length === PAGE_SIZE', async () => {
      let callCount = 0;
      tableResults['employees'] = {
        get data() {
          callCount++;
          if (callCount === 1) return Array.from({ length: 1000 }).map((_, i) => ({ id: `emp${i}` }));
          return [];
        },
        error: null
      };

      const res = await orderService.getBaseEmployees();
      expect(res).toHaveLength(1000);
      expect(callCount).toBe(2);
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

describe('orderService month-wide paging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getMonthRaw orders by a unique column so offset pages cannot skip rows', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable(idRows(1001), calls) as never);

    const rows = await orderService.getMonthRaw(2026, 4);

    expect(rows).toHaveLength(1001);
    expect(callsTo(calls, 'order')).toEqual([['id'], ['id']]);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });

  it('getEmployeeAppAssignments reads every assignment past the 1000-row cap', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable(idRows(1001, { employee_id: 'e1', app_id: 'a1' }), calls) as never);

    const rows = await orderService.getEmployeeAppAssignments();

    expect(rows).toHaveLength(1001);
    expect(callsTo(calls, 'order')).toContainEqual(['id']);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });
});
