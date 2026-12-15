import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

type QueryCall = { table: string; method: string; args: unknown[] };

/**
 * `tableResults` behaves exactly like the shared harness (one result per table).
 * `tablePages` layers a per-table FIFO on top so the paging loop can be driven
 * page-by-page; once it drains, the table falls back to `tableResults`.
 * `queryCalls` records the chained builder calls so the date bounds and
 * `.range()` offsets the service computes can be asserted.
 */
const { tableResults, tablePages, queryCalls, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const tablePagesLocal: Record<string, MockQueryResult[]> = {};
  const queryCallsLocal: QueryCall[] = [];

  return {
    tableResults: tableResultsLocal,
    tablePages: tablePagesLocal,
    queryCalls: queryCallsLocal,
    fromMock: vi.fn((table: string) => {
      const queued = tablePagesLocal[table];
      const result =
        queued && queued.length > 0
          ? (queued.shift() as MockQueryResult)
          : (tableResultsLocal[table] ?? { data: null, error: null });

      const inner = createQueryBuilder(result) as Record<string, unknown>;
      const recorder: unknown = new Proxy(
        {},
        {
          get(_target, prop: string | symbol) {
            if (prop === 'then' || prop === 'catch' || prop === 'finally') {
              return inner[prop as string];
            }
            return (...args: unknown[]) => {
              queryCallsLocal.push({ table, method: String(prop), args });
              return recorder;
            };
          },
        },
      );
      return recorder;
    }),
  };
});

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
const MISSING_RPC = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.get_monthly_active_employee_ids(p_month_year) in the schema cache' } };

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import { employeeActivityService, monthStartEnd, toMonthKey } from './employeeActivityService';

const idRows = (ids: (string | null | undefined)[]) => ids.map((id) => ({ employee_id: id }));

const argsFor = (table: string, method: string) =>
  queryCalls.filter((call) => call.table === table && call.method === method).map((call) => call.args);

const fromCallsFor = (table: string) => fromMock.mock.calls.filter(([name]) => name === table).length;

const PAGE_SIZE = 1000;

describe('employeeActivityService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tablePages)) Reflect.deleteProperty(tablePages, key);
    queryCalls.length = 0;
    // Default: the RPC is not deployed, so every existing case drives the paging fallback.
    rpcMock.mockResolvedValue(MISSING_RPC);
  });

  describe('toMonthKey', () => {
    it('formats a date as a zero-padded yyyy-MM key', () => {
      expect(toMonthKey(new Date(2026, 0, 15))).toBe('2026-01');
    });

    it('keeps the calendar month of the last day of December', () => {
      expect(toMonthKey(new Date(2026, 11, 31))).toBe('2026-12');
    });
  });

  describe('monthStartEnd', () => {
    it('returns the first and last day of a 30-day month', () => {
      expect(monthStartEnd('2026-04')).toEqual({ start: '2026-04-01', end: '2026-04-30' });
    });

    it('returns Feb 28 as the end of February in a non-leap year', () => {
      expect(monthStartEnd('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    });

    it('returns Feb 29 as the end of February in a leap year', () => {
      expect(monthStartEnd('2024-02')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
    });

    it('handles December without spilling the start date into the next year', () => {
      expect(monthStartEnd('2026-12')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    });

    it('accepts an unpadded month number', () => {
      expect(monthStartEnd('2026-4')).toEqual(monthStartEnd('2026-04'));
    });

    it('rolls an out-of-range month index into the following year', () => {
      expect(monthStartEnd('2026-13')).toEqual({ start: '2027-01-01', end: '2027-01-31' });
    });

    it('rolls month 00 back into the previous December', () => {
      expect(monthStartEnd('2026-00')).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    });

    it('throws on a month key that does not parse as numbers', () => {
      expect(() => monthStartEnd('not-a-month')).toThrow(RangeError);
    });
  });

  describe('getMonthlyActiveEmployeeIds', () => {
    it('unions employee ids across all four sources and echoes the month key', async () => {
      tableResults.daily_orders = { data: idRows(['e1', 'e2']), error: null };
      tableResults.daily_shifts = { data: idRows(['e3']), error: null };
      tableResults.attendance = { data: idRows(['e4']), error: null };
      tableResults.salary_records = { data: idRows(['e5']), error: null };

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(res.monthKey).toBe('2026-04');
      expect([...res.employeeIds].sort()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    });

    it('orders every source by a unique column before ranging over it', async () => {
      // Regression: each source paginated with .range() and NO ORDER BY at all,
      // so Postgres had no stable row order between two page queries and a
      // row could be skipped by both pages instead of counted once.
      tableResults.daily_orders = { data: idRows(['e1']), error: null };
      tableResults.daily_shifts = { data: idRows(['e2']), error: null };
      tableResults.attendance = { data: idRows(['e3']), error: null };
      tableResults.salary_records = { data: idRows(['e4']), error: null };

      await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      for (const table of ['daily_orders', 'daily_shifts', 'attendance', 'salary_records']) {
        const orderCalls = queryCalls.filter((c) => c.table === table && c.method === 'order');
        expect(orderCalls).toEqual([{ table, method: 'order', args: ['id'] }]);
      }
    });

    it('restricts orderEmployeeIds to daily_orders only', async () => {
      tableResults.daily_orders = { data: idRows(['e1']), error: null };
      tableResults.daily_shifts = { data: idRows(['e2']), error: null };
      tableResults.attendance = { data: idRows(['e3']), error: null };
      tableResults.salary_records = { data: idRows(['e4']), error: null };

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect([...res.orderEmployeeIds]).toEqual(['e1']);
      expect(res.employeeIds.has('e2')).toBe(true);
      expect(res.orderEmployeeIds.has('e2')).toBe(false);
    });

    it('deduplicates ids repeated within and across sources', async () => {
      tableResults.daily_orders = { data: idRows(['e1', 'e1', 'e1']), error: null };
      tableResults.daily_shifts = { data: idRows(['e1']), error: null };
      tableResults.attendance = { data: idRows(['e1']), error: null };
      tableResults.salary_records = { data: idRows(['e1']), error: null };

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(res.employeeIds.size).toBe(1);
      expect(res.orderEmployeeIds.size).toBe(1);
    });

    it('drops rows whose employee_id is null, undefined or an empty string', async () => {
      tableResults.daily_orders = { data: idRows([null, '', undefined, 'e1']), error: null };
      tableResults.daily_shifts = { data: idRows([null, '']), error: null };
      tableResults.attendance = { data: idRows([undefined]), error: null };
      tableResults.salary_records = { data: idRows(['']), error: null };

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect([...res.employeeIds]).toEqual(['e1']);
      expect([...res.orderEmployeeIds]).toEqual(['e1']);
    });

    it('returns empty sets when every source returns null data', async () => {
      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(res).toEqual({
        monthKey: '2026-04',
        employeeIds: new Set<string>(),
        orderEmployeeIds: new Set<string>(),
      });
    });

    it('returns a fresh result object rather than shared set instances', async () => {
      tableResults.daily_orders = { data: idRows(['e1']), error: null };

      const first = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');
      const second = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(first.employeeIds).not.toBe(second.employeeIds);
      expect(first.employeeIds).not.toBe(first.orderEmployeeIds);
    });

    it('bounds the date-keyed tables by the derived month start and end', async () => {
      await employeeActivityService.getMonthlyActiveEmployeeIds('2024-02');

      for (const table of ['daily_orders', 'daily_shifts', 'attendance']) {
        expect(argsFor(table, 'gte')).toEqual([['date', '2024-02-01']]);
        expect(argsFor(table, 'lte')).toEqual([['date', '2024-02-29']]);
        expect(argsFor(table, 'select')).toEqual([['employee_id']]);
      }
    });

    it('filters salary_records by month_year instead of a date range', async () => {
      await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(argsFor('salary_records', 'eq')).toEqual([['month_year', '2026-04']]);
      expect(argsFor('salary_records', 'gte')).toEqual([]);
      expect(argsFor('salary_records', 'lte')).toEqual([]);
    });

    it('requests the first page as an inclusive 0..999 range', async () => {
      await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(argsFor('daily_orders', 'range')).toEqual([[0, PAGE_SIZE - 1]]);
    });

    it('stops after one request per table when the page is not full', async () => {
      tableResults.daily_orders = { data: idRows(['e1']), error: null };

      await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(fromMock).toHaveBeenCalledTimes(4);
      expect(fromCallsFor('daily_orders')).toBe(1);
    });

    it('keeps paging while a page comes back exactly full and merges every page', async () => {
      const firstPage = idRows(Array.from({ length: PAGE_SIZE }, (_, i) => `p1-${i}`));
      tablePages.daily_orders = [
        { data: firstPage, error: null },
        { data: idRows(['p2-a', 'p2-b']), error: null },
      ];

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(fromCallsFor('daily_orders')).toBe(2);
      expect(argsFor('daily_orders', 'range')).toEqual([
        [0, PAGE_SIZE - 1],
        [PAGE_SIZE, 2 * PAGE_SIZE - 1],
      ]);
      expect(res.employeeIds.size).toBe(PAGE_SIZE + 2);
      expect(res.employeeIds.has('p1-0')).toBe(true);
      expect(res.employeeIds.has('p2-b')).toBe(true);
      expect(res.orderEmployeeIds.size).toBe(PAGE_SIZE + 2);
    });

    it('stops paging when a full page is followed by an empty one', async () => {
      tablePages.daily_shifts = [
        { data: idRows(Array.from({ length: PAGE_SIZE }, (_, i) => `s${i}`)), error: null },
        { data: [], error: null },
      ];

      const res = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(fromCallsFor('daily_shifts')).toBe(2);
      expect(res.employeeIds.size).toBe(PAGE_SIZE);
      expect(res.orderEmployeeIds.size).toBe(0);
    });

    it.each([
      ['daily_orders'],
      ['daily_shifts'],
      ['attendance'],
      ['salary_records'],
    ])('rejects when the %s query returns an error', async (table) => {
      tableResults[table] = { data: null, error: new Error(`${table} exploded`) };

      await expect(employeeActivityService.getMonthlyActiveEmployeeIds('2026-04')).rejects.toThrow(
        `${table} exploded`,
      );
    });

    it('rejects with a ServiceError naming the failing source', async () => {
      tableResults.attendance = { data: null, error: { message: 'boom' } };

      const err = await employeeActivityService
        .getMonthlyActiveEmployeeIds('2026-04')
        .catch((e: unknown) => e);

      expect(err).toBeInstanceOf(Error);
      expect((err as Error).name).toBe('ServiceError');
      expect((err as Error).message).toBe('boom');
    });

    it('rejects when a later page fails even though the first page succeeded', async () => {
      tablePages.attendance = [
        { data: idRows(Array.from({ length: PAGE_SIZE }, (_, i) => `a${i}`)), error: null },
        { data: null, error: new Error('page two failed') },
      ];

      await expect(employeeActivityService.getMonthlyActiveEmployeeIds('2026-04')).rejects.toThrow(
        'page two failed',
      );
    });

    it('rejects before issuing any query when the month key is malformed', async () => {
      await expect(employeeActivityService.getMonthlyActiveEmployeeIds('')).rejects.toThrow(RangeError);
      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  describe('getMonthlyActiveEmployeeIds via the RPC', () => {
    it('returns both id sets from one RPC call without reading any table', async () => {
      rpcMock.mockResolvedValue({
        data: { employee_ids: ['e1', 'e2', 'e3'], order_employee_ids: ['e1'] },
        error: null,
      });

      const result = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(rpcMock).toHaveBeenCalledWith('get_monthly_active_employee_ids', { p_month_year: '2026-04' });
      expect(fromMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        monthKey: '2026-04',
        employeeIds: new Set(['e1', 'e2', 'e3']),
        orderEmployeeIds: new Set(['e1']),
      });
    });

    it('returns the same shape as the paging fallback for the same data', async () => {
      tableResults.daily_orders = { data: idRows(['e1']), error: null };
      tableResults.daily_shifts = { data: idRows(['e2']), error: null };
      tableResults.attendance = { data: idRows(['e3']), error: null };
      tableResults.salary_records = { data: idRows(['e4']), error: null };
      const paged = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      rpcMock.mockResolvedValue({
        data: { employee_ids: ['e1', 'e2', 'e3', 'e4'], order_employee_ids: ['e1'] },
        error: null,
      });
      const viaRpc = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(viaRpc).toEqual(paged);
    });

    it('falls back to the table reads when Postgres reports the function as undefined (42883)', async () => {
      rpcMock.mockResolvedValue({ data: null, error: { code: '42883', message: 'function does not exist' } });
      tableResults.daily_orders = { data: idRows(['e1']), error: null };

      const result = await employeeActivityService.getMonthlyActiveEmployeeIds('2026-04');

      expect(fromCallsFor('daily_orders')).toBe(1);
      expect(result.orderEmployeeIds).toEqual(new Set(['e1']));
    });

    it('surfaces any other RPC error instead of falling back', async () => {
      rpcMock.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied for function' } });

      await expect(employeeActivityService.getMonthlyActiveEmployeeIds('2026-04')).rejects.toThrow();
      expect(fromMock).not.toHaveBeenCalled();
    });
  });
});
