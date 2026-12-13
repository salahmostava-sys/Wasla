import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';
import { ServiceError } from '@services/serviceError';

type ChainCall = { table: string; method: string; args: unknown[] };

/**
 * The shared `createQueryBuilder` answers every chained method with itself, so it
 * cannot show *how* a query was built. This wraps it: the awaited value still comes
 * from the shared harness, while each chained call is recorded so the tests can prove
 * the employee filter and the row caps are actually applied.
 */
function recordingBuilder(table: string, result: MockQueryResult, calls: ChainCall[]) {
  const thenable = createQueryBuilder(result) as Record<string, unknown>;
  const proxy: unknown = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then' || prop === 'catch' || prop === 'finally') return thenable[prop as string];
        return (...args: unknown[]) => {
          calls.push({ table, method: String(prop), args });
          return proxy;
        };
      },
    },
  );
  return proxy;
}

const { tableResults, chainCalls, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const chainCallsLocal: ChainCall[] = [];
  return {
    tableResults: tableResultsLocal,
    chainCalls: chainCallsLocal,
    fromMock: vi.fn((table: string) =>
      recordingBuilder(table, tableResultsLocal[table] ?? { data: null, error: null }, chainCallsLocal),
    ),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { employeeProfileService } from './employeeProfileService';

const EMPLOYEE_ID = 'emp-42';

const advanceRows = [
  {
    id: 'adv-1',
    amount: 3000,
    monthly_amount: 750,
    disbursement_date: '2026-01-10',
    first_deduction_month: '2026-02',
    status: 'active',
    note: null,
    advance_installments: [
      { id: 'inst-1', month_year: '2026-02', amount: 750, status: 'deducted', deducted_at: '2026-02-28' },
      { id: 'inst-2', month_year: '2026-03', amount: 750, status: 'pending', deducted_at: null },
    ],
  },
];

const salaryRows = [
  {
    id: 'sal-1',
    month_year: '2026-03',
    base_salary: 4000,
    allowances: 300,
    attendance_deduction: 100,
    advance_deduction: 750,
    external_deduction: 0,
    manual_deduction: 50,
    net_salary: 3400,
    is_approved: true,
  },
];

const appRows = [
  { id: 'ea-1', app_id: 'app-1', status: 'active', username: 'driver42', apps: { name: 'HungerStation' } },
];

const orderRows = [
  { id: 'do-1', date: '2026-03-31', orders_count: 32, app_id: 'app-1', apps: { name: 'HungerStation', brand_color: '#f97316' } },
];

function seedAllTables() {
  tableResults.advances = { data: advanceRows, error: null };
  tableResults.salary_records = { data: salaryRows, error: null };
  tableResults.employee_apps = { data: appRows, error: null };
  tableResults.daily_orders = { data: orderRows, error: null };
}

/** Splits a PostgREST select list on top-level commas and drops any embedded column group. */
function topLevelColumns(select: string): string[] {
  const columns: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of select) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      columns.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  columns.push(current);
  return columns.map((column) => column.trim().split('(')[0].trim()).filter(Boolean);
}

const argsOf = (table: string, method: string) =>
  chainCalls.find((call) => call.table === table && call.method === method)?.args;

const selectOf = (table: string) => argsOf(table, 'select')?.[0] as string;

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected getRelatedData to reject, but it resolved');
}

describe('employeeProfileService.getRelatedData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    chainCalls.length = 0;
  });

  describe('returned shape', () => {
    it('lands every query on its own key of the result', async () => {
      seedAllTables();

      await expect(employeeProfileService.getRelatedData(EMPLOYEE_ID)).resolves.toEqual({
        advances: advanceRows,
        salaries: salaryRows,
        employeeApps: appRows,
        dailyOrders: orderRows,
      });
    });

    it('hands the rows back untouched instead of copying or reshaping them', async () => {
      seedAllTables();

      const result = await employeeProfileService.getRelatedData(EMPLOYEE_ID);

      expect(result.advances).toBe(advanceRows);
      expect(result.advances[0].advance_installments).toBe(advanceRows[0].advance_installments);
      expect(result.salaries).toBe(salaryRows);
      expect(result.employeeApps).toBe(appRows);
      expect(result.dailyOrders).toEqual(orderRows);
      expect(result.dailyOrders[0]).toBe(orderRows[0]);
    });

    it('returns four empty arrays when every query comes back with null data', async () => {
      await expect(employeeProfileService.getRelatedData(EMPLOYEE_ID)).resolves.toEqual({
        advances: [],
        salaries: [],
        employeeApps: [],
        dailyOrders: [],
      });
    });

    it.each([
      ['advances', 'advances'],
      ['salary_records', 'salaries'],
      ['employee_apps', 'employeeApps'],
      ['daily_orders', 'dailyOrders'],
    ] as const)('empties only %s when its query returns null, leaving the other keys populated', async (table, key) => {
      seedAllTables();
      tableResults[table] = { data: null, error: null };

      const result = await employeeProfileService.getRelatedData(EMPLOYEE_ID);

      expect(result[key]).toEqual([]);
      const populated = Object.entries(result).filter(([name]) => name !== key);
      expect(populated).toHaveLength(3);
      for (const [, rows] of populated) expect(rows).toHaveLength(1);
    });

    it('treats a missing data property the same as null', async () => {
      tableResults.advances = { error: null };

      const result = await employeeProfileService.getRelatedData(EMPLOYEE_ID);

      expect(result.advances).toEqual([]);
    });

    it('returns an empty array when daily_orders returns no rows', async () => {
      const emptyRows: unknown[] = [];
      tableResults.daily_orders = { data: emptyRows, error: null };

      const result = await employeeProfileService.getRelatedData(EMPLOYEE_ID);

      expect(result.dailyOrders).toEqual([]);
    });
  });

  describe('error handling', () => {
    it.each([
      ['advances', 'advances query failed'],
      ['salary_records', 'salary query failed'],
      ['employee_apps', 'employee apps query failed'],
      ['daily_orders', 'daily orders query failed'],
    ])('rejects with a ServiceError carrying the %s failure', async (table, message) => {
      seedAllTables();
      const raw = new Error(message);
      tableResults[table] = { data: null, error: raw };

      const error = await rejectionOf(employeeProfileService.getRelatedData(EMPLOYEE_ID));

      expect(error).toBeInstanceOf(ServiceError);
      expect(error.message).toBe(message);
      expect((error as ServiceError).cause).toBe(raw);
    });

    it.each([
      ['advances', 'employeeProfileService.getRelatedData.advances'],
      ['salary_records', 'employeeProfileService.getRelatedData.salaries'],
      ['employee_apps', 'employeeProfileService.getRelatedData.employeeApps'],
      ['daily_orders', 'employeeProfileService.getRelatedData.dailyOrders'],
    ])('names the %s query in the fallback message when the error carries none', async (table, context) => {
      seedAllTables();
      tableResults[table] = { data: null, error: { code: '42501' } };

      const error = await rejectionOf(employeeProfileService.getRelatedData(EMPLOYEE_ID));

      expect(error.message).toBe(`Service failure: ${context}`);
    });

    it('reports the advances failure when the last query fails too', async () => {
      seedAllTables();
      tableResults.advances = { data: null, error: new Error('advances down') };
      tableResults.daily_orders = { data: null, error: new Error('orders down') };

      const error = await rejectionOf(employeeProfileService.getRelatedData(EMPLOYEE_ID));

      expect(error.message).toBe('advances down');
    });

    it('reports the salaries failure ahead of a simultaneous employee-apps failure', async () => {
      seedAllTables();
      tableResults.salary_records = { data: null, error: new Error('salaries down') };
      tableResults.employee_apps = { data: null, error: new Error('apps down') };

      const error = await rejectionOf(employeeProfileService.getRelatedData(EMPLOYEE_ID));

      expect(error.message).toBe('salaries down');
    });

    it('surfaces the sanitized Arabic message for a permission-denied postgres error', async () => {
      seedAllTables();
      tableResults.salary_records = { data: null, error: { message: 'permission denied for table salary_records' } };

      const error = await rejectionOf(employeeProfileService.getRelatedData(EMPLOYEE_ID));

      expect(error.message).toBe('عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.');
    });

    it('discards data returned alongside an error instead of partially resolving', async () => {
      seedAllTables();
      tableResults.employee_apps = { data: appRows, error: new Error('stale read') };

      await expect(employeeProfileService.getRelatedData(EMPLOYEE_ID)).rejects.toThrow('stale read');
    });

    it('still dispatches all four queries when the first one fails', async () => {
      tableResults.advances = { data: null, error: new Error('advances down') };

      await expect(employeeProfileService.getRelatedData(EMPLOYEE_ID)).rejects.toThrow('advances down');
      expect(fromMock.mock.calls.map(([table]) => table)).toEqual([
        'advances',
        'salary_records',
        'employee_apps',
        'daily_orders',
      ]);
    });
  });

  describe('query construction', () => {
    beforeEach(async () => {
      seedAllTables();
      await employeeProfileService.getRelatedData(EMPLOYEE_ID);
    });

    it('reads each table exactly once', () => {
      expect(fromMock).toHaveBeenCalledTimes(4);
    });

    it.each(['advances', 'salary_records', 'employee_apps', 'daily_orders'])(
      'scopes the %s query to the requested employee',
      (table) => {
        expect(argsOf(table, 'eq')).toEqual(['employee_id', EMPLOYEE_ID]);
      },
    );

    it.each([
      ['advances', 200],
      ['salary_records', 60],
      ['employee_apps', 100],
    ])('caps the %s query at %i rows', (table, limit) => {
      expect(argsOf(table as string, 'limit')).toEqual([limit]);
    });

    it('paginates the daily_orders query via range instead of hitting the 1000-row PostgREST cap', () => {
      expect(argsOf('daily_orders', 'range')).toEqual([0, 999]);
    });

    it.each([
      ['advances', 'disbursement_date'],
      ['salary_records', 'month_year'],
      ['daily_orders', 'date'],
    ])('sorts %s by %s, newest first', (table, column) => {
      expect(argsOf(table, 'order')).toEqual([column, { ascending: false }]);
    });

    it('leaves app assignments unordered', () => {
      expect(argsOf('employee_apps', 'order')).toBeUndefined();
    });

    it.each([
      [
        'advances',
        ['id', 'amount', 'monthly_amount', 'disbursement_date', 'first_deduction_month', 'status', 'note', 'advance_installments'],
      ],
      [
        'salary_records',
        [
          'id',
          'month_year',
          'base_salary',
          'allowances',
          'attendance_deduction',
          'advance_deduction',
          'external_deduction',
          'manual_deduction',
          'net_salary',
          'is_approved',
        ],
      ],
      ['employee_apps', ['id', 'app_id', 'status', 'username', 'apps']],
      ['daily_orders', ['id', 'date', 'orders_count', 'app_id', 'apps']],
    ])('selects exactly the %s columns the exported interface promises', (table, columns) => {
      expect(topLevelColumns(selectOf(table as string))).toEqual(columns);
    });

    it('embeds the related rows the profile screen renders', () => {
      expect(selectOf('advances')).toContain('advance_installments(id, month_year, amount, status, deducted_at)');
      expect(selectOf('employee_apps')).toContain('apps(name)');
      expect(selectOf('daily_orders')).toContain('apps(name, brand_color)');
    });
  });
});

describe('employeeProfileService.getVehicleAssignments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    chainCalls.length = 0;
  });

  const assignmentRows = [
    { id: 'va-1', start_date: '2026-11-01', end_date: null, returned_at: null, vehicles: { plate_number: 'ABC 123', brand: 'Honda' } },
  ];

  it('returns the employee assignments newest first, capped at 10', async () => {
    tableResults.vehicle_assignments = { data: assignmentRows, error: null };

    await expect(employeeProfileService.getVehicleAssignments(EMPLOYEE_ID)).resolves.toBe(assignmentRows);
    expect(argsOf('vehicle_assignments', 'eq')).toEqual(['employee_id', EMPLOYEE_ID]);
    expect(argsOf('vehicle_assignments', 'order')).toEqual(['start_date', { ascending: false }]);
    expect(argsOf('vehicle_assignments', 'limit')).toEqual([10]);
    expect(selectOf('vehicle_assignments')).toContain('vehicles(plate_number, brand)');
  });

  it('returns an empty list when there are none', async () => {
    await expect(employeeProfileService.getVehicleAssignments(EMPLOYEE_ID)).resolves.toEqual([]);
  });

  it('rejects on a query error', async () => {
    tableResults.vehicle_assignments = { data: null, error: new Error('down') };
    await expect(employeeProfileService.getVehicleAssignments(EMPLOYEE_ID)).rejects.toThrow('down');
  });
});

describe('employeeProfileService.getRecentActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    chainCalls.length = 0;
  });

  const activityRows = [{ id: 'a-1', action: 'UPDATE', created_at: '2026-12-08T05:18:00Z', user_id: 'u-1' }];

  it('reads the five latest audit rows for this employee record', async () => {
    tableResults.audit_log = { data: activityRows, error: null };

    await expect(employeeProfileService.getRecentActivity(EMPLOYEE_ID)).resolves.toBe(activityRows);
    const eqCalls = chainCalls.filter((call) => call.table === 'audit_log' && call.method === 'eq').map((call) => call.args);
    expect(eqCalls).toEqual([['table_name', 'employees'], ['record_id', EMPLOYEE_ID]]);
    expect(argsOf('audit_log', 'order')).toEqual(['created_at', { ascending: false }]);
    expect(argsOf('audit_log', 'limit')).toEqual([5]);
  });

  it.each([{ code: '42501' }, { code: 'PGRST301' }, { message: 'permission denied for table audit_log' }])(
    'resolves an empty list when the reader may not see the audit log (%o)',
    async (error) => {
      tableResults.audit_log = { data: null, error };
      await expect(employeeProfileService.getRecentActivity(EMPLOYEE_ID)).resolves.toEqual([]);
    },
  );

  it('rejects on any other error', async () => {
    tableResults.audit_log = { data: null, error: { code: '500', message: 'boom' } };
    await expect(employeeProfileService.getRecentActivity(EMPLOYEE_ID)).rejects.toThrow();
  });
});
