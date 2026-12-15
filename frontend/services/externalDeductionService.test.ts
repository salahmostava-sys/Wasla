import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, tableQueues, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  // Per-table FIFO of results, used by the paginating read where a single
  // `from(table)` name is hit several times with a different payload each time.
  const tableQueuesLocal: Record<string, MockQueryResult[]> = {};
  return {
    tableResults: tableResultsLocal,
    tableQueues: tableQueuesLocal,
    fromMock: vi.fn((table: string) => {
      const queued = tableQueuesLocal[table];
      const next = queued && queued.length > 0 ? queued.shift() : undefined;
      return createQueryBuilder(next ?? tableResultsLocal[table] ?? { data: null, error: null });
    }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { externalDeductionService } from './externalDeductionService';
import { ServiceError } from '@services/serviceError';

/**
 * The shared query builder proxy answers every chained method with itself and keeps no
 * record of the arguments, so the filters cannot be inspected through it. This builder
 * behaves the same way (chain, then await → result) but remembers the calls, which is
 * what lets the "approved only" and "this month only" scoping be asserted.
 */
type RecordingBuilder = Promise<MockQueryResult> & {
  select: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
};

function createRecordingBuilder(result: MockQueryResult): RecordingBuilder {
  const builder = Promise.resolve(result) as RecordingBuilder;
  builder.select = vi.fn(() => builder);
  builder.eq = vi.fn(() => builder);
  builder.order = vi.fn(() => builder);
  builder.range = vi.fn(() => builder);
  return builder;
}

describe('externalDeductionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tableQueues)) Reflect.deleteProperty(tableQueues, key);
  });

  describe('getApprovedByMonth', () => {
    it('returns the deduction rows for the month unchanged', async () => {
      const rows = [
        { employee_id: 'emp-1', amount: 150 },
        { employee_id: 'emp-2', amount: 75.5 },
      ];
      tableResults.external_deductions = { data: rows, error: null };

      const result = await externalDeductionService.getApprovedByMonth('2026-03');

      expect(result).toEqual(rows);
    });

    it('keeps every row per employee and does not aggregate, round or drop zero amounts', async () => {
      // Net pay depends on the caller summing these itself; if the service ever started
      // collapsing rows per employee, an employee with two fines would lose one of them.
      const rows = [
        { employee_id: 'emp-1', amount: 120 },
        { employee_id: 'emp-1', amount: 30.25 },
        { employee_id: 'emp-2', amount: 0 },
        { employee_id: 'emp-3', amount: -40 },
      ];
      tableResults.external_deductions = { data: rows, error: null };

      const result = await externalDeductionService.getApprovedByMonth('2026-03');

      expect(result).toHaveLength(4);
      expect(result).toEqual(rows);
    });

    it('returns an empty array when the month has no approved deductions', async () => {
      tableResults.external_deductions = { data: [], error: null };

      await expect(externalDeductionService.getApprovedByMonth('2026-03')).resolves.toEqual([]);
    });

    it('returns an empty array instead of null when Supabase yields no data', async () => {
      tableResults.external_deductions = { data: null, error: null };
      await expect(externalDeductionService.getApprovedByMonth('2026-03')).resolves.toEqual([]);

      // A payload with no `data` key at all (e.g. a HEAD/count-style response).
      tableResults.external_deductions = { error: null };
      await expect(externalDeductionService.getApprovedByMonth('2026-03')).resolves.toEqual([]);
    });

    it('queries external_deductions scoped to the month and to approved rows only', async () => {
      const builder = createRecordingBuilder({ data: [], error: null });
      fromMock.mockImplementationOnce(() => builder as never);

      await externalDeductionService.getApprovedByMonth('2026-03');

      expect(fromMock).toHaveBeenCalledWith('external_deductions');
      expect(builder.select).toHaveBeenCalledWith('employee_id, amount, type, payroll_note, payment_status');
      expect(builder.eq).toHaveBeenNthCalledWith(1, 'apply_month', '2026-03');
      expect(builder.eq).toHaveBeenNthCalledWith(2, 'approval_status', 'approved');
    });

    it('orders by a unique column and ranges over the first page', async () => {
      const builder = createRecordingBuilder({ data: [], error: null });
      fromMock.mockImplementationOnce(() => builder as never);

      await externalDeductionService.getApprovedByMonth('2026-03');

      expect(builder.order).toHaveBeenCalledWith('id');
      expect(builder.range).toHaveBeenCalledWith(0, 999);
      expect(builder.order.mock.invocationCallOrder[0]).toBeLessThan(builder.range.mock.invocationCallOrder[0]);
    });

    it('pages past the 1000-row cap instead of silently truncating approved deductions', async () => {
      // Regression: a month with more than 1000 approved deductions used to lose
      // every row past the first page with no error, so those employees were
      // never having the deduction subtracted from net pay.
      const page1 = Array.from({ length: 1000 }, (_, i) => ({ employee_id: `emp-${i}`, amount: 1 }));
      const page2 = [
        { employee_id: 'emp-1000', amount: 2 },
        { employee_id: 'emp-1001', amount: 3 },
      ];
      tableQueues.external_deductions = [
        { data: page1, error: null },
        { data: page2, error: null },
      ];

      const result = await externalDeductionService.getApprovedByMonth('2026-03');

      expect(result).toHaveLength(1002);
      expect(result[999]).toEqual({ employee_id: 'emp-999', amount: 1 });
      expect(result[1001]).toEqual({ employee_id: 'emp-1001', amount: 3 });
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('stops after a full page followed by an empty one', async () => {
      const page1 = Array.from({ length: 1000 }, (_, i) => ({ employee_id: `emp-${i}`, amount: 1 }));
      tableQueues.external_deductions = [
        { data: page1, error: null },
        { data: [], error: null },
      ];

      const result = await externalDeductionService.getApprovedByMonth('2026-03');

      expect(result).toHaveLength(1000);
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('throws instead of returning a partial result when a later page fails', async () => {
      const page1 = Array.from({ length: 1000 }, (_, i) => ({ employee_id: `emp-${i}`, amount: 1 }));
      tableQueues.external_deductions = [
        { data: page1, error: null },
        { data: null, error: new Error('page two failed') },
      ];

      await expect(externalDeductionService.getApprovedByMonth('2026-03')).rejects.toThrow('page two failed');
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('passes the month string through verbatim without normalising it', async () => {
      const builder = createRecordingBuilder({ data: [], error: null });
      fromMock.mockImplementationOnce(() => builder as never);

      await externalDeductionService.getApprovedByMonth('2026-3');

      expect(builder.eq).toHaveBeenNthCalledWith(1, 'apply_month', '2026-3');
    });

    it('throws a ServiceError that carries the Supabase message and the original error', async () => {
      const supabaseError = { code: 'PGRST301', message: 'connection reset by peer' };
      tableResults.external_deductions = { data: null, error: supabaseError };

      const thrown = await externalDeductionService
        .getApprovedByMonth('2026-03')
        .then(() => null)
        .catch((error: unknown) => error);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('connection reset by peer');
      expect((thrown as ServiceError).cause).toBe(supabaseError);
    });

    it('labels a message-less Supabase error with this service and method', async () => {
      tableResults.external_deductions = { data: null, error: { code: '42501' } };

      await expect(externalDeductionService.getApprovedByMonth('2026-03')).rejects.toThrow(
        'Service failure: externalDeductionService.getApprovedByMonth',
      );
    });

    it('translates a permission-denied error into the user-facing Arabic message', async () => {
      tableResults.external_deductions = {
        data: null,
        error: { message: 'permission denied for table external_deductions' },
      };

      await expect(externalDeductionService.getApprovedByMonth('2026-03')).rejects.toThrow(
        'عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.',
      );
    });

    it('throws rather than returning a partial page when data and error arrive together', async () => {
      // PostgREST can return rows alongside a statement timeout; handing those to the
      // salary calculation would silently under-deduct the employees that are missing.
      tableResults.external_deductions = {
        data: [{ employee_id: 'emp-1', amount: 150 }],
        error: { message: 'canceling statement due to statement timeout' },
      };

      await expect(externalDeductionService.getApprovedByMonth('2026-03')).rejects.toThrow(
        'انتهى وقت الاتصال بالخادم، يرجى المحاولة لاحقاً.',
      );
    });
  });
});
