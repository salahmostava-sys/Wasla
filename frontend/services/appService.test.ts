import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }),
    ),
    rpcMock: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock, rpc: rpcMock },
}));


import { appService } from './appService';

describe('appService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcMock.mockResolvedValue({ data: null, error: null });
    for (const k of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, k);
  });

  describe('getAll', () => {
    it('returns apps on success', async () => {
      tableResults.apps = {
        data: [{ id: 'a1', name: 'App', is_active: true }],
      };
      const rows = await appService.getAll();
      expect(rows).toHaveLength(1);
    });

    it('throws on error', async () => {
      tableResults.apps = { data: null, error: new Error('db') };
      await expect(appService.getAll()).rejects.toThrow('db');
    });
  });

  describe('getMonthlyApps', () => {
    it('returns apps with is_active_this_month mapped', async () => {
      tableResults.apps = { data: [{ id: 'a1', is_active: true }, { id: 'a2', is_active: false }] };
      const res = await appService.getMonthlyApps('2024-01');
      expect(res[0].is_active_this_month).toBe(true);
      expect(res[1].is_active_this_month).toBe(false);
    });
  });

  describe('create', () => {
    it('inserts app', async () => {
      await appService.create({ name: 'App', name_en: null, brand_color: '#000', text_color: '#fff', is_active: true, custom_columns: [] });
      expect(fromMock).toHaveBeenCalledWith('apps');
    });
  });

  describe('update', () => {
    it('never writes the hours settings, even when the caller spreads a loaded app', async () => {
      const calls: Array<[string, unknown[]]> = [];
      fromMock.mockImplementationOnce(() => createQueryBuilder({ data: null, error: null }, (m, args) => calls.push([m, args])));
      const loaded = {
        name: 'App', name_en: null, brand_color: '#000', text_color: '#fff', is_active: true, custom_columns: [],
        work_type: 'orders' as const, track_hours: true, monthly_hours_target: 260, default_shift_hours: 10,
      };
      await appService.update('a1', loaded);
      const written = calls.find(([m]) => m === 'update')?.[1][0] as Record<string, unknown>;
      expect(written).toMatchObject({ name: 'App', work_type: 'orders' });
      expect(written).not.toHaveProperty('track_hours');
      expect(written).not.toHaveProperty('monthly_hours_target');
      expect(written).not.toHaveProperty('default_shift_hours');
    });

    it('updateHoursSettings writes exactly the three hours columns', async () => {
      const calls: Array<[string, unknown[]]> = [];
      fromMock.mockImplementationOnce(() => createQueryBuilder({ data: null, error: null }, (m, args) => calls.push([m, args])));
      await appService.updateHoursSettings('a1', { track_hours: true, monthly_hours_target: 260, default_shift_hours: null });
      expect(calls.find(([m]) => m === 'update')?.[1][0]).toEqual({ track_hours: true, monthly_hours_target: 260, default_shift_hours: null });
      expect(calls.find(([m]) => m === 'eq')?.[1]).toEqual(['id', 'a1']);
    });

    it('updates app', async () => {
      await appService.update('a1', { name: 'App', name_en: null, brand_color: '#000', text_color: '#fff', is_active: true, custom_columns: [] });
      expect(fromMock).toHaveBeenCalledWith('apps');
    });
  });

  describe('toggleMonthlyActive', () => {
    it('updates is_active', async () => {
      await appService.toggleMonthlyActive('a1', '2024-01', true);
      expect(fromMock).toHaveBeenCalledWith('app_monthly_activations');
    });
  });

  describe('delete', () => {
    it('soft deletes app', async () => {
      await appService.delete('a1');
      expect(fromMock).toHaveBeenCalledWith('apps');
    });
  });

  describe('permanentDelete', () => {
    it('deletes atomically via permanent_delete_app RPC', async () => {
      await appService.permanentDelete('a1');
      expect(rpcMock).toHaveBeenCalledWith('permanent_delete_app', { p_app_id: 'a1' });
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('reports a real RPC failure (not a missing function) without touching any table', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Apps delete and salary scheme delete permissions are required' } });
      await expect(appService.permanentDelete('a1')).rejects.toThrow();
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('refuses a non-atomic fallback when the RPC is missing and deletes nothing', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
      await expect(appService.permanentDelete('a1')).rejects.toThrow();
      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  describe('getActiveAssignmentsWithEmployees', () => {
    it('throws when a page of assignments fails to load', async () => {
      tableResults.employee_apps = { data: null, error: { message: 'page failed' } };
      await expect(appService.getActiveAssignmentsWithEmployees()).rejects.toThrow();
    });
  });

  describe('getAppDependencies', () => {
    it('returns counts of dependent records', async () => {
      tableResults.employee_apps = { count: 1 };
      tableResults.daily_orders = { count: 2 };
      tableResults.app_targets = { count: 0 };
      tableResults.pricing_rules = { count: 0 };
      const res = await appService.getAppDependencies('a1');
      expect(res.hasAnyDependencies).toBe(true);
      expect(res.employeeAppsCount).toBe(1);
    });

    it('counts the activation and salary-tier rows that permanent delete also removes', async () => {
      tableResults.employee_apps = { count: 0 };
      tableResults.daily_orders = { count: 0 };
      tableResults.app_targets = { count: 0 };
      tableResults.pricing_rules = { count: 0 };
      tableResults.daily_shifts = { count: 0 };
      tableResults.app_hybrid_rules = { count: 0 };
      tableResults.app_monthly_activations = { count: 3 };
      tableResults.salary_tiers = { count: 2 };
      const res = await appService.getAppDependencies('a1');
      expect(res.monthlyActivationsCount).toBe(3);
      expect(res.salaryTiersCount).toBe(2);
      expect(res.hasAnyDependencies).toBe(true);
    });
  });

  describe('countActiveEmployeeApps', () => {
    it('returns count', async () => {
      tableResults.employee_apps = { count: 7 };
      const count = await appService.countActiveEmployeeApps('a1');
      expect(count).toBe(7);
    });
  });

  describe('getActiveEmployeeAppsWithEmployees', () => {
    it('returns employees for app', async () => {
      tableResults.employee_apps = { data: [{ app_id: 'a1', employee_id: 'e1' }] };
      const res = await appService.getActiveEmployeeAppsWithEmployees('a1');
      expect(res).toHaveLength(1);
    });
  });

  describe('getActiveAssignmentsWithEmployees', () => {
    it('returns assignments', async () => {
      tableResults.employee_apps = { data: [{ app_id: 'a1' }] };
      const res = await appService.getActiveAssignmentsWithEmployees();
      expect(res).toHaveLength(1);
    });
  });

  describe('getEmployeeMonthlyOrders', () => {
    it('returns orders', async () => {
      tableResults.daily_orders = { data: [{ orders_count: 5 }] };
      const res = await appService.getEmployeeMonthlyOrders('e1', 'a1', '2024-01-01', '2024-01-31');
      expect(res).toHaveLength(1);
    });
  });

  describe('getMonthlyOrdersForApp', () => {
    it('returns orders for app', async () => {
      tableResults.daily_orders = { data: [{ employee_id: 'e1', orders_count: 5 }] };
      const res = await appService.getMonthlyOrdersForApp('a1', '2024-01-01', '2024-01-31');
      expect(res).toHaveLength(1);
    });
  });

  describe('assignScheme', () => {
    it('assigns scheme', async () => {
      await appService.assignScheme('a1', 's1');
      expect(fromMock).toHaveBeenCalledWith('apps');
    });
  });

  describe('getActiveWithScheme', () => {
    it('returns apps with scheme', async () => {
      tableResults.apps = { data: [{ id: 'a1' }] };
      const res = await appService.getActiveWithScheme();
      expect(res).toHaveLength(1);
    });
  });

  describe('getActiveWithSalarySchemes', () => {
    it('returns apps with full salary schemes', async () => {
      tableResults.apps = { data: [{ id: 'a1' }] };
      const res = await appService.getActiveWithSalarySchemes();
      expect(res).toHaveLength(1);
    });
  });

  describe('getAppTargetForMonth', () => {
    it('returns target if found', async () => {
      tableResults.app_targets = { data: { target_orders: 100, employee_target_orders: 50 } };
      const res = await appService.getAppTargetForMonth('a1', '2024-01');
      expect(res).toEqual({ targetOrders: 100, employeeTargetOrders: 50 });
    });

    it('returns null if no target', async () => {
      tableResults.app_targets = { data: null };
      const res = await appService.getAppTargetForMonth('a1', '2024-01');
      expect(res).toEqual({ targetOrders: null, employeeTargetOrders: null });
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

describe('appService.getMonthlyOrdersForApp paging', () => {
  it('reads every order row past the 1000-row cap in a stable id order', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable(idRows(1500), calls));

    const result = await appService.getMonthlyOrdersForApp('app-1', '2026-04-01', '2026-04-30');

    expect(result).toHaveLength(1500);
    expect(callsTo(calls, 'order')).toEqual([['id'], ['id']]);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });

  it('throws when a page fails', async () => {
    fromMock.mockImplementation(() => createQueryBuilder({ data: null, error: new Error('orders down') }));
    await expect(appService.getMonthlyOrdersForApp('app-1', '2026-04-01', '2026-04-30')).rejects.toThrow('orders down');
  });
});
