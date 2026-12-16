import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, rpcResults, fromMock, rpcMock, removeMock, uploadMock, logErrorMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const rpcResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    rpcResults: rpcResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    rpcMock: vi.fn((fn: string) => Promise.resolve(rpcResultsLocal[fn] ?? { data: null, error: null })),
    removeMock: vi.fn().mockResolvedValue({ error: null }),
    uploadMock: vi.fn().mockResolvedValue({ data: { path: 'mock' }, error: null }),
    logErrorMock: vi.fn(),
  };
});

vi.mock('@shared/lib/logger', () => ({
  logError: logErrorMock,
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    storage: {
      from: vi.fn(() => ({
        upload: uploadMock,
        remove: removeMock,
      })),
    },
  },
}));


import { employeeService } from './employeeService';

describe('employeeService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, k);
    for (const k of Object.keys(rpcResults)) Reflect.deleteProperty(rpcResults, k);
  });

  describe('getAll', () => {
    it('fetchEmployees returns data', async () => {
      tableResults.employees = {
        data: [{ id: 'e1', name: 'Ahmed', employee_apps: [{ apps: { id: 'app1', name: 'App 1' } }] }],
        error: null,
      };

      const rows = await employeeService.getAll();
      expect(rows).toEqual([{ id: 'e1', name: 'Ahmed', employee_apps: [{ apps: { id: 'app1', name: 'App 1' } }], platform_apps: [{ id: 'app1', name: 'App 1' }] }]);
    });

    it('orders by name and a unique tiebreaker, not just name', async () => {
      // Regression: two employees can share a name; id breaks the tie so
      // paging is deterministic instead of silently dropping or duplicating
      // an employee row across the page boundary.
      const orderCalls: unknown[][] = [];
      const builder: Record<string, ReturnType<typeof vi.fn>> = {
        select: vi.fn(() => builder),
        order: vi.fn((...args: unknown[]) => { orderCalls.push(args); return builder; }),
        range: vi.fn(() => Promise.resolve({ data: [], error: null })),
      };
      fromMock.mockImplementationOnce(() => builder as never);

      await employeeService.getAll();

      expect(orderCalls).toEqual([['name', { ascending: true }], ['id', { ascending: true }]]);
    });

    it('forwards cancellation to the Supabase query', async () => {
      const controller = new AbortController();
      const abortSignalMock = vi.fn(() => Promise.resolve({ data: [], error: null }));
      const builder: Record<string, ReturnType<typeof vi.fn>> = {
        select: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn(() => builder),
        abortSignal: abortSignalMock,
      };
      fromMock.mockImplementationOnce(() => builder as never);

      await employeeService.getAll(controller.signal);

      expect(abortSignalMock).toHaveBeenCalledWith(controller.signal);
    });
  });

  describe('getPaged', () => {
    it('returns paginated data with filters', async () => {
      tableResults.employees = { data: [{ id: '1' }], count: 1 };
      const res = await employeeService.getPaged({ page: 1, pageSize: 10, filters: { branch: 'makkah', status: 'active', search: 'test' } });
      expect(res.rows).toEqual([{ id: '1' }]);
      expect(res.total).toBe(1);
    });
  });

  describe('exportEmployees', () => {
    it('chunks and exports all employees', async () => {
      fromMock
        .mockImplementationOnce(() => createQueryBuilder({ data: Array(100).fill({ id: '1' }), error: null }))
        .mockImplementationOnce(() => createQueryBuilder({ data: [{ id: '101' }], error: null }));
      const res = await employeeService.exportEmployees({ chunkSize: 100 });
      expect(res).toHaveLength(101);
    });
  });



  describe('deleteById', () => {
    it('deletes if no blocking records', async () => {
      rpcResults.check_employee_operational_records = { data: false };
      await employeeService.deleteById('e1');
      expect(rpcMock).toHaveBeenCalled();
      expect(fromMock).toHaveBeenCalledWith('employees');
    });

    it('throws if blocking records exist', async () => {
      rpcResults.check_employee_operational_records = { data: true };
      await expect(employeeService.deleteById('e1')).rejects.toThrow('لا يمكن حذف المندوب');
    });
  });

  describe('getActiveForSalaryContext', () => {
    it('paginates salary context', async () => {
      tableResults.employees = { data: [{ id: 'e1' }] };
      const res = await employeeService.getActiveForSalaryContext();
      expect(res).toHaveLength(1);
    });
  });



  describe('getEmployeeAssignedAppNames', () => {
    it('gets names', async () => {
      tableResults.employee_apps = { data: [{ apps: { name: 'App1' } }] };
      const res = await employeeService.getEmployeeAssignedAppNames('e1');
      expect(res).toEqual(['App1']);
    });
  });

  describe('simple query methods return data', () => {
    it.each([
      ['getById', () => employeeService.getById('e1'), 'employees', { id: 'e1' }],
      ['findByNationalId', () => employeeService.findByNationalId('123'), 'employees', { id: 'e1' }],
      ['getActiveSalarySchemes', () => employeeService.getActiveSalarySchemes(), 'salary_schemes', [{ id: 's1' }]],
      ['getActiveApps', () => employeeService.getActiveApps(), 'apps', [{ id: 'a1' }]],
    ] as const)('%s returns expected data', async (_name, call, tableName, payload) => {
      tableResults[tableName] = { data: payload, error: null };
      await expect(call()).resolves.toEqual(payload);
    });
  });

  describe('simple query methods throw on database error', () => {
    it.each([
      ['getById', () => employeeService.getById('e1'), 'employees'],
      ['findByNationalId', () => employeeService.findByNationalId('123'), 'employees'],
      ['getActiveSalarySchemes', () => employeeService.getActiveSalarySchemes(), 'salary_schemes'],
      ['getActiveApps', () => employeeService.getActiveApps(), 'apps'],
    ])('%s throws when query fails', async (_name, call, tableName) => {
      tableResults[tableName] = { data: null, error: new Error(`${tableName} error`) };
      await expect(call()).rejects.toThrow(`${tableName} error`);
    });
  });

  describe('createEmployee', () => {
    it('returns created employee', async () => {
      tableResults.employees = { data: { id: 'e1', name: 'A' } };
      const res = await employeeService.createEmployee({ name: 'A' });
      expect(res).toEqual({ id: 'e1', name: 'A' });
    });
    it('throws on database error', async () => {
      tableResults.employees = { data: null, error: new Error('duplicate key') };
      await expect(employeeService.createEmployee({ name: 'A' })).rejects.toThrow();
    });
  });

  describe('updateEmployee', () => {
    it('completes without error on success', async () => {
      tableResults.employees = { data: null };
      await expect(employeeService.updateEmployee('e1', { name: 'B' })).resolves.toBeUndefined();
    });
    it('throws on database error', async () => {
      tableResults.employees = { data: null, error: new Error('update failed') };
      await expect(employeeService.updateEmployee('e1', { name: 'B' })).rejects.toThrow('update failed');
    });
  });

  describe('updateInlineEmployeeField', () => {
    it.each(['active', 'inactive', 'ended'])('updates only employee status to %s', async value => {
      const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
      fromMock.mockImplementationOnce(() => ({ update }) as never);
      await employeeService.updateInlineEmployeeField('e1', { field: 'status', value });
      expect(update).toHaveBeenCalledWith({ status: value });
    });

    it.each(['terminated', '', null])('rejects invalid employee status %s', async value => {
      await expect(employeeService.updateInlineEmployeeField('e1', { field: 'status', value })).rejects.toThrow('invalid employee status');
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('persists sponsorship changes through the allowlisted update', async () => {
      const update = vi.fn();
      const builder = { update, eq: vi.fn().mockResolvedValue({ error: null }) };
      update.mockReturnValue(builder);
      fromMock.mockImplementationOnce(() => builder as never);
      await employeeService.updateInlineEmployeeField('e1', { field: 'sponsorship_status', value: 'not_sponsored' });
      expect(update).toHaveBeenCalledWith({ sponsorship_status: 'not_sponsored' });
    });

    it('saves inline platform changes as assignments instead of an employee column', async () => {
      await employeeService.updateInlineEmployeeField('e1', { field: 'platform_apps', value: [{ id: 'a1', name: 'App 1' }] });
      expect(rpcMock).toHaveBeenCalledWith('save_employee_platform_assignments', {
        p_employee_id: 'e1',
        p_app_ids: ['a1'],
      });
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('updates an allowlisted lightweight field', async () => {
      const updateMock = vi.fn();
      const eqMock = vi.fn().mockResolvedValue({ data: null, error: null });
      const builder = { update: updateMock, eq: eqMock };
      updateMock.mockReturnValue(builder);
      fromMock.mockImplementationOnce(() => builder as never);

      await expect(employeeService.updateInlineEmployeeField('e1', {
        field: 'name_en',
        value: 'Ahmed Ali',
      })).resolves.toBeUndefined();

      expect(updateMock).toHaveBeenCalledWith({ name_en: 'Ahmed Ali' });
      expect(eqMock).toHaveBeenCalledWith('id', 'e1');
    });

    it('preserves the city and cities payload for the allowlisted city editor', async () => {
      const updateMock = vi.fn();
      const eqMock = vi.fn().mockResolvedValue({ data: null, error: null });
      const builder = { update: updateMock, eq: eqMock };
      updateMock.mockReturnValue(builder);
      fromMock.mockImplementationOnce(() => builder as never);

      await employeeService.updateInlineEmployeeField('e1', {
        field: 'city',
        value: 'jeddah',
        cities: ['jeddah', 'makkah'],
      });

      expect(updateMock).toHaveBeenCalledWith({ city: 'jeddah', cities: ['jeddah', 'makkah'] });
    });

    it('rejects a disallowed field before creating a Supabase update', async () => {
      await expect(employeeService.updateInlineEmployeeField('e1', {
        field: 'phone',
        value: '0500000000',
      } as never)).rejects.toThrow('phone');

      expect(fromMock).not.toHaveBeenCalled();
      expect(logErrorMock).toHaveBeenCalled();
    });

    it('does not swallow a malformed allowlisted city update', async () => {
      await expect(employeeService.updateInlineEmployeeField('e1', {
        field: 'city',
        value: 'jeddah',
      } as never)).rejects.toThrow('cities');

      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  it.each(['createEmployee', 'updateEmployee'] as const)('normalizes employee contact fields before %s writes them', async (method) => {
    const write = vi.fn();
    const builder = {
      insert: write, update: write,
      select: vi.fn(() => builder),
      single: vi.fn().mockResolvedValue({ data: { id: 'e1' }, error: null }),
      eq: vi.fn().mockResolvedValue({ error: null }),
    };
    write.mockReturnValue(builder);
    fromMock.mockImplementationOnce(() => builder as never);
    const payload = { name: 'Ahmed', email: ' ahmed@example.com ', bank_account_number: 'sa03 8000\t0000 6080 1016 7519', iban: 'sa03\n80000000608010167519' };
    if (method === 'createEmployee') await employeeService.createEmployee(payload);
    else await employeeService.updateEmployee('e1', payload);
    expect(write).toHaveBeenCalledWith({ name: 'Ahmed', email: 'AHMED@EXAMPLE.COM', bank_account_number: 'SA0380000000608010167519', iban: 'SA0380000000608010167519' });
    expect(payload.email).toBe(' ahmed@example.com ');
  });

  describe('uploadEmployeeDocument', () => {
    it('uploads safely', async () => {
      const file = new File([''], 'test.png');
      await employeeService.uploadEmployeeDocument('e1/doc.png', file);
      expect(uploadMock).toHaveBeenCalled();
    });

    it('throws on unsafe path', async () => {
      const file = new File([''], 'test.png');
      await expect(employeeService.uploadEmployeeDocument('../e1/doc.png', file)).rejects.toThrow();
    });
  });

  describe('updateEmployeeDocumentPaths', () => {
    it('completes without error on success', async () => {
      tableResults.employees = { data: null };
      await expect(employeeService.updateEmployeeDocumentPaths('e1', { id: 'e1' })).resolves.toBeUndefined();
    });
    it('throws on database error', async () => {
      tableResults.employees = { data: null, error: new Error('paths update failed') };
      await expect(employeeService.updateEmployeeDocumentPaths('e1', { id: 'e1' })).rejects.toThrow('paths update failed');
    });
  });

  describe('deleting one employee document', () => {
    beforeEach(() => {
      fromMock.mockReturnValueOnce(createQueryBuilder({ data: { id_photo_url: 'e1/id.png' } }));
    });

    it('clears the reference before removing the stored file', async () => {
      const update = vi.fn();
      fromMock.mockReturnValueOnce(createQueryBuilder({}, update));
      await employeeService.deleteEmployeeDocument('e1', 'id_photo_url');
      expect(update.mock.calls).toEqual([['update', [{ id_photo_url: null }]], ['eq', ['id', 'e1']]]);
      expect(update).toHaveBeenCalledBefore(removeMock);
      expect(removeMock).toHaveBeenCalledWith(['e1/id.png']);
    });

    it('keeps the file when the update fails', async () => {
      tableResults.employees = { error: new Error('update failed') };
      await expect(employeeService.deleteEmployeeDocument('e1', 'id_photo_url')).rejects.toThrow('update failed');
      expect(removeMock).not.toHaveBeenCalled();
    });

    it('reports storage failures', async () => {
      removeMock.mockResolvedValueOnce({ error: new Error('remove failed') });
      await expect(employeeService.deleteEmployeeDocument('e1', 'id_photo_url')).rejects.toThrow('remove failed');
    });
  });

  describe('platform assignments without the RPC', () => {
    const appId = '12345678-1234-1234-1234-123456789012';
    beforeEach(() => {
      rpcResults.save_employee_platform_assignments = { error: { code: 'PGRST202' } };
    });

    it('keeps selected platforms during employee-scoped cleanup', async () => {
      const calls = vi.fn();
      fromMock.mockReturnValueOnce(createQueryBuilder({}, calls)).mockReturnValueOnce(createQueryBuilder({}, calls));
      await employeeService.replaceEmployeeApps('e1', [appId, appId]);
      expect(calls.mock.calls).toEqual([
        ['upsert', [[{ employee_id: 'e1', app_id: appId, status: 'active' }], { onConflict: 'employee_id,app_id' }]],
        ['delete', []], ['eq', ['employee_id', 'e1']], ['filter', ['app_id', 'not.in', `(${appId})`]],
      ]);
    });

    it('rejects malformed IDs before making any partial assignment changes', async () => {
      await expect(employeeService.replaceEmployeeApps('e1', [appId, 'invalid'])).rejects.toThrow('Invalid platform ID');
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('stops before cleanup on upsert failure', async () => {
      tableResults.employee_apps = { error: new Error('upsert failed') };
      await expect(employeeService.replaceEmployeeApps('e1', [appId])).rejects.toThrow('upsert failed');
      expect(fromMock).toHaveBeenCalledTimes(1);
    });

    it('reports cleanup failures when clearing assignments', async () => {
      const calls = vi.fn();
      fromMock.mockReturnValueOnce(createQueryBuilder({ error: new Error('cleanup failed') }, calls));
      await expect(employeeService.replaceEmployeeApps('e1', [])).rejects.toThrow('cleanup failed');
      expect(calls.mock.calls).toEqual([['delete', []], ['eq', ['employee_id', 'e1']]]);
    });
  });

  describe('deleteEmployeeDocuments', () => {
    it('skips invalid paths and never calls storage for an empty selection', async () => {
      await employeeService.deleteEmployeeDocuments(['', '../other/id.png', 'e1/../id.png']);
      expect(removeMock).not.toHaveBeenCalled();
      await employeeService.deleteEmployeeDocuments(['', 'e1/photo.jpg', '../other/id.png']);
      expect(removeMock).toHaveBeenCalledWith(['e1/photo.jpg']);
    });

    it('deletes safe paths', async () => {
      await employeeService.deleteEmployeeDocuments(['e1/doc.png']);
      expect(removeMock).toHaveBeenCalled();
    });
  });

  describe('replaceEmployeeApps', () => {
    it('delegates to atomic save_employee_platform_assignments RPC on success', async () => {
      rpcResults.save_employee_platform_assignments = { data: null, error: null };
      await expect(employeeService.replaceEmployeeApps('e1', ['a1', 'a2'])).resolves.toBeUndefined();
      expect(rpcMock).toHaveBeenCalledWith('save_employee_platform_assignments', {
        p_employee_id: 'e1',
        p_app_ids: ['a1', 'a2'],
      });
    });
    it('throws on database error', async () => {
      rpcResults.save_employee_platform_assignments = { data: null, error: new Error('replace failed') };
      await expect(employeeService.replaceEmployeeApps('e1', ['a1'])).rejects.toThrow('replace failed');
    });
  });

  describe('upsertEmployeeApp', () => {
    it('completes without error on success', async () => {
      tableResults.employee_apps = { data: null };
      await expect(employeeService.upsertEmployeeApp('e1', 'a1')).resolves.toBeUndefined();
    });
    it('throws on database error', async () => {
      tableResults.employee_apps = { data: null, error: new Error('upsert app failed') };
      await expect(employeeService.upsertEmployeeApp('e1', 'a1')).rejects.toThrow('upsert app failed');
    });
  });

  describe('updateCity', () => {
    it('completes without error on success', async () => {
      tableResults.employees = { data: null };
      await expect(employeeService.updateCity('e1', 'jeddah')).resolves.toBeUndefined();
    });
    it('throws on database error', async () => {
      tableResults.employees = { data: null, error: new Error('city update failed') };
      await expect(employeeService.updateCity('e1', 'jeddah')).rejects.toThrow('city update failed');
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

const callsTo = (calls: RecordedCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

describe('employeeService list reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getAll selects explicit columns instead of every employee column', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable([], calls));

    await employeeService.getAll();

    const [[selection]] = callsTo(calls, 'select') as [[string]];
    expect(selection).not.toMatch(/(^|,\s*)\*/);
    for (const column of ['id', 'name', 'status', 'base_salary', 'telegram_chat_id', 'dob', 'employee_apps(']) {
      expect(selection).toContain(column);
    }
  });

  it.each([
    ['getActiveEmployees', () => employeeService.getActiveEmployees()],
    ['getActiveForSalaryContext', () => employeeService.getActiveForSalaryContext()],
  ])('%s breaks name ties with id while paging', async (_name, call) => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable([], calls));

    await call();

    expect(callsTo(calls, 'order')).toEqual([['name'], ['id']]);
  });
});
