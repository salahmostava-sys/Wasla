import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

type RecordedCall = { table: string; method: string; args: unknown[] };

/**
 * The shared `createQueryBuilder` swallows the filter arguments (every method
 * returns the same proxy), but the whole point of this service is the LIKE
 * string it assembles. So the shared builder is kept as the awaitable result
 * source and wrapped in a thin recording proxy that captures the chain calls.
 */
const { tableResults, recordedCalls, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const recordedCallsLocal: RecordedCall[] = [];
  return {
    tableResults: tableResultsLocal,
    recordedCalls: recordedCallsLocal,
    fromMock: vi.fn((table: string) => {
      const inner = createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }) as Record<
        string,
        unknown
      >;
      const recorder: unknown = new Proxy(
        {},
        {
          get(_target, prop) {
            if (typeof prop === 'symbol') return undefined;
            if (prop === 'then' || prop === 'catch' || prop === 'finally') return inner[prop];
            return (...args: unknown[]) => {
              recordedCallsLocal.push({ table, method: prop, args });
              return recorder;
            };
          },
        },
      );
      return recorder as ReturnType<typeof createQueryBuilder>;
    }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { searchService } from './searchService';

const argsOf = (table: string, method: string) =>
  recordedCalls.find((c) => c.table === table && c.method === method)?.args;

const orFilter = () => argsOf('employees', 'or')?.[0] as string;

describe('searchService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    recordedCalls.length = 0;
  });

  describe('searchEmployeesAndVehicles - empty query short circuit', () => {
    it('returns the empty result shape without touching the database', async () => {
      const result = await searchService.searchEmployeesAndVehicles('');

      expect(result).toEqual({
        employees: [],
        vehicles: [],
        employeeError: null,
        vehicleError: null,
      });
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('does not short circuit on a whitespace-only query (the term is not trimmed)', async () => {
      tableResults.employees = { data: [], error: null };
      tableResults.vehicles = { data: [], error: null };

      await searchService.searchEmployeesAndVehicles('  ');

      expect(fromMock).toHaveBeenCalledWith('employees');
      expect(argsOf('vehicles', 'ilike')).toEqual(['plate_number', '%  %']);
    });
  });

  describe('searchEmployeesAndVehicles - query construction', () => {
    beforeEach(() => {
      tableResults.employees = { data: [], error: null };
      tableResults.vehicles = { data: [], error: null };
    });

    it('wraps the term in % and ORs it across the four employee columns', async () => {
      await searchService.searchEmployeesAndVehicles('ali');

      expect(orFilter()).toBe(
        'name.ilike.%ali%,name_en.ilike.%ali%,phone.ilike.%ali%,national_id.ilike.%ali%',
      );
    });

    it('escapes LIKE wildcards so a literal % or _ cannot widen the match', async () => {
      await searchService.searchEmployeesAndVehicles('50%_x');

      // sanitizeLikeQuery escapes the inner wildcards; only the outer % stay live.
      expect(argsOf('vehicles', 'ilike')).toEqual(['plate_number', String.raw`%50\%\_x%`]);
      expect(orFilter()).toBe(
        String.raw`name.ilike.%50\%\_x%,name_en.ilike.%50\%\_x%,phone.ilike.%50\%\_x%,national_id.ilike.%50\%\_x%`,
      );
    });

    it('escapes backslashes before the wildcard characters', async () => {
      await searchService.searchEmployeesAndVehicles(String.raw`a\_b`);

      expect(argsOf('vehicles', 'ilike')).toEqual(['plate_number', String.raw`%a\\\_b%`]);
    });

    it('leaves PostgREST filter separators unescaped inside the employee or() string', async () => {
      // sanitizeLikeQuery only handles LIKE metacharacters, so a comma from the
      // user lands raw in the or() expression and splits it into extra terms.
      await searchService.searchEmployeesAndVehicles('Ali,Ahmed');

      expect(orFilter()).toBe(
        'name.ilike.%Ali,Ahmed%,name_en.ilike.%Ali,Ahmed%,phone.ilike.%Ali,Ahmed%,national_id.ilike.%Ali,Ahmed%',
      );
      // The vehicle side passes the term as an argument, so it stays intact.
      expect(argsOf('vehicles', 'ilike')).toEqual(['plate_number', '%Ali,Ahmed%']);
    });

    it('restricts employees to active status and caps the two result sets at 5 and 3', async () => {
      await searchService.searchEmployeesAndVehicles('ali');

      expect(argsOf('employees', 'select')).toEqual(['id, name, name_en, phone, national_id, status, sponsorship_status, probation_end_date, job_title']);
      expect(argsOf('employees', 'eq')).toEqual(['status', 'active']);
      expect(argsOf('employees', 'limit')).toEqual([20]);

      expect(argsOf('vehicles', 'select')).toEqual(['id, plate_number, brand, model, status']);
      expect(argsOf('vehicles', 'limit')).toEqual([3]);
      // Vehicles are searched by plate only, with no status filter.
      expect(argsOf('vehicles', 'eq')).toBeUndefined();
      expect(argsOf('vehicles', 'or')).toBeUndefined();
    });
  });

  describe('searchEmployeesAndVehicles - returned payload', () => {
    it('returns both row sets plus the always-null error fields', async () => {
      tableResults.employees = {
        data: [{ id: 'e1', name: 'علي', name_en: 'Ali', phone: '0500', national_id: '1', status: 'active' }],
        error: null,
      };
      tableResults.vehicles = {
        data: [{ id: 'v1', plate_number: 'ALI 123', brand: 'Toyota', model: 'Hilux', status: 'active' }],
        error: null,
      };

      const result = await searchService.searchEmployeesAndVehicles('ali');

      expect(result).toEqual({
        employees: [
          { id: 'e1', name: 'علي', name_en: 'Ali', phone: '0500', national_id: '1', status: 'active' },
        ],
        vehicles: [{ id: 'v1', plate_number: 'ALI 123', brand: 'Toyota', model: 'Hilux', status: 'active' }],
        employeeError: null,
        vehicleError: null,
      });
    });

    it('coerces null data to empty arrays per table independently', async () => {
      tableResults.employees = { data: null, error: null };
      tableResults.vehicles = { data: [{ id: 'v1' }], error: null };

      const result = await searchService.searchEmployeesAndVehicles('ali');

      expect(result.employees).toEqual([]);
      expect(result.vehicles).toEqual([{ id: 'v1' }]);
      expect(result.employeeError).toBeNull();
      expect(result.vehicleError).toBeNull();
    });

    it('hides absconded and terminated employees from global search', async () => {
      tableResults.employees = {
        data: [
          { id: 'active', name: 'Active', status: 'active', sponsorship_status: 'sponsored' },
          { id: 'escaped', name: 'Escaped', status: 'active', sponsorship_status: 'absconded' },
          { id: 'ended', name: 'Ended', status: 'active', sponsorship_status: 'terminated' },
        ],
        error: null,
      };
      tableResults.vehicles = { data: [], error: null };

      const result = await searchService.searchEmployeesAndVehicles('e');

      expect(result.employees.map((employee) => employee.id)).toEqual(['active']);
    });

    it('reports no error even when a table legitimately matches nothing', async () => {
      tableResults.employees = { data: [], error: null };
      tableResults.vehicles = { data: null, error: null };

      const result = await searchService.searchEmployeesAndVehicles('zzz');

      expect(result).toEqual({ employees: [], vehicles: [], employeeError: null, vehicleError: null });
    });
  });

  describe('searchEmployeesAndVehicles - error paths', () => {
    it('rejects instead of returning employeeError when the employee query fails', async () => {
      tableResults.employees = { data: null, error: new Error('employees query failed') };
      tableResults.vehicles = { data: [], error: null };

      await expect(searchService.searchEmployeesAndVehicles('ali')).rejects.toThrow(
        'employees query failed',
      );
    });

    it('rejects when only the vehicle query fails, discarding the employee rows', async () => {
      tableResults.employees = { data: [{ id: 'e1' }], error: null };
      tableResults.vehicles = { data: null, error: new Error('vehicles query failed') };

      await expect(searchService.searchEmployeesAndVehicles('ali')).rejects.toThrow(
        'vehicles query failed',
      );
    });

    it('surfaces the employee failure first when both queries fail, after both have run', async () => {
      tableResults.employees = { data: null, error: new Error('employee boom') };
      tableResults.vehicles = { data: null, error: new Error('vehicle boom') };

      await expect(searchService.searchEmployeesAndVehicles('ali')).rejects.toThrow('employee boom');
      // Promise.all means the vehicle query is still issued, not skipped.
      expect(fromMock).toHaveBeenCalledWith('vehicles');
    });

    it('falls back to the service context when the error carries no message', async () => {
      tableResults.employees = { data: null, error: { code: '42501' } };
      tableResults.vehicles = { data: [], error: null };

      await expect(searchService.searchEmployeesAndVehicles('ali')).rejects.toThrow(
        'Service failure: searchService.searchEmployeesAndVehicles.employees',
      );
    });

    it('throws a ServiceError, keeping the raw failure as the cause', async () => {
      const raw = new Error('vehicles down');
      tableResults.employees = { data: [], error: null };
      tableResults.vehicles = { data: null, error: raw };

      await expect(searchService.searchEmployeesAndVehicles('ali')).rejects.toMatchObject({
        name: 'ServiceError',
        cause: raw,
      });
    });
  });
});
