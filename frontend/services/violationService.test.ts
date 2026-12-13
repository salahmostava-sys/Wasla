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
  supabase: { from: fromMock, rpc: rpcMock },
}));


import { violationService } from './violationService';
import { ServiceError } from '@services/serviceError';

describe('violationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    rpcMock.mockResolvedValue({ data: 0, error: null });
  });

  describe('violation review queue', () => {
    it('loads pending review rows', async () => {
      tableResults.violation_review_queue = { data: [{ id: 'r1', status: 'pending' }], error: null };
      await expect(violationService.getViolationReviews()).resolves.toEqual([{ id: 'r1', status: 'pending' }]);
    });

    it('transfers only the review ids sent to the atomic RPC', async () => {
      rpcMock.mockResolvedValue({ data: 2, error: null });
      await expect(violationService.transferAssignedViolationReviews(['r1', 'r2'])).resolves.toBe(2);
      expect(rpcMock).toHaveBeenCalledWith('transfer_assigned_violation_reviews', { p_review_ids: ['r1', 'r2'] });
    });

    it('does not issue a delete for an empty selection', async () => {
      await violationService.deleteViolationReviews([]);
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('treats numbers in either the review queue or staged violations as duplicates', async () => {
      tableResults.violation_review_queue = { data: [{ violation_number: '1002' }], error: null };
      tableResults.external_deductions = { data: [{ violation_number: '1001' }], error: null };

      await expect(violationService.getExistingViolationNumbers()).resolves.toEqual(new Set(['1001', '1002']));
    });
  });

  describe('getRentalViolationCharges', () => {
    const charge = (n: number) => ({ id: `c${n}`, violation_number: `v${n}` });

    it('pages past the 1000-row API cap and returns every charge', async () => {
      const page1 = Array.from({ length: 1000 }, (_, i) => charge(i));
      const page2 = Array.from({ length: 500 }, (_, i) => charge(1000 + i));
      const calls: Array<[string, unknown[]]> = [];
      const record = (method: string, args: unknown[]) => calls.push([method, args]);
      fromMock
        .mockImplementationOnce(() => createQueryBuilder({ data: page1, error: null }, record))
        .mockImplementationOnce(() => createQueryBuilder({ data: page2, error: null }, record));

      const rows = await violationService.getRentalViolationCharges();

      expect(rows).toHaveLength(1500);
      expect(fromMock).toHaveBeenCalledTimes(2);
      // Each page asks for the next 1000-row window, in order.
      expect(calls.filter(([method]) => method === 'range').map(([, args]) => args)).toEqual([[0, 999], [1000, 1999]]);
      // `id` is the deterministic tiebreaker after the date ordering on every page.
      const orderCalls = calls.filter(([method]) => method === 'order').map(([, args]) => args);
      expect(orderCalls).toEqual([
        ['incident_date', { ascending: false }], ['id'],
        ['incident_date', { ascending: false }], ['id'],
      ]);
    });

    it('wraps a Supabase error in a ServiceError', async () => {
      const failure = new Error('rls');
      tableResults.rental_violation_charges = { data: null, error: failure };

      const rejection = await violationService.getRentalViolationCharges().catch((e: unknown) => e);

      expect(rejection).toBeInstanceOf(ServiceError);
      expect((rejection as ServiceError).message).toContain('rls');
      expect((rejection as ServiceError).cause).toBe(failure);
    });
  });

  describe('getViolations', () => {
    it('returns rows on success', async () => {
      tableResults.external_deductions = {
        data: [{ id: 'd1', employee_id: 'e1', amount: 100, incident_date: '2026-03-01', apply_month: '2026-03', approval_status: 'pending', note: null }],
        error: null,
      };

      const rows = await violationService.getViolations();
      expect(rows).toHaveLength(1);
      expect(rows[0].id).toBe('d1');
      expect(fromMock).toHaveBeenCalledWith('external_deductions');
    });

    it('throws on Supabase error', async () => {
      tableResults.external_deductions = { data: null, error: new Error('rls') };
      await expect(violationService.getViolations()).rejects.toThrow('rls');
    });
  });

  describe('getRentalVehiclePlates', () => {
    it('returns the Arabic and English plates for rental motorcycles', async () => {
      tableResults.vehicle_rental_assignments = {
        data: [{
          lessor_name: 'شركة النقل السريع',
          start_date: '2026-03-01',
          end_date: null,
          vehicles: { plate_number: '٩٧٦٦ ب أ', plate_number_en: '9766 BA', type: 'motorcycle' },
        }],
        error: null,
      };

      await expect(violationService.getRentalVehiclePlates()).resolves.toEqual([
        {
          plate_number: '٩٧٦٦ ب أ',
          plate_number_en: '9766 BA',
          rental_lessor_name: 'شركة النقل السريع',
          rental_start_date: '2026-03-01',
          rental_end_date: null,
        },
      ]);
      expect(fromMock).toHaveBeenCalledWith('vehicle_rental_assignments');
    });
  });

  describe('findVehiclesByPlateQuery', () => {
    it('returns matches on success', async () => {
      tableResults.vehicles = {
        data: [{ id: 'v1', plate_number: 'أ ب ج', plate_number_en: null, brand: 'X', type: 'car' }],
        error: null,
      };

      const rows = await violationService.findVehiclesByPlateQuery('أ');
      expect(rows).toHaveLength(1);
      expect(fromMock).toHaveBeenCalledWith('vehicles');
    });

    it('throws on Supabase error', async () => {
      tableResults.vehicles = { data: null, error: new Error('conn refused') };
      await expect(violationService.findVehiclesByPlateQuery('x')).rejects.toThrow('conn refused');
    });
  });

  describe('findVehicleIdsByPlate', () => {
    it('returns vehicle ids', async () => {
      tableResults.vehicles = { data: [{ id: 'v1' }], error: null };
      const res = await violationService.findVehicleIdsByPlate('123');
      expect(res).toEqual([{ id: 'v1' }]);
    });
  });

  describe('getAssignmentsByVehicleIds', () => {
    it('returns assignments', async () => {
      tableResults.vehicle_assignments = { data: [{ id: 'a1' }], error: null };
      const res = await violationService.getAssignmentsByVehicleIds(['v1']);
      expect(res).toEqual([{ id: 'a1' }]);
    });
  });

  describe('getExistingFineDeductions', () => {
    it('returns existing deductions', async () => {
      tableResults.external_deductions = { data: [{ id: 'd1' }], error: null };
      const res = await violationService.getExistingFineDeductions(['e1'], '2026-03-01', '2026-03');
      expect(res).toEqual([{ id: 'd1' }]);
    });
  });

  describe('createFineDeduction', () => {
    it('creates fine deduction', async () => {
      tableResults.external_deductions = { data: { id: 'd1' }, error: null };
      const res = await violationService.createFineDeduction({});
      expect(res).toEqual({ id: 'd1' });
    });
  });

  describe('updateViolation', () => {
    it('updates violation', async () => {
      tableResults.external_deductions = { data: null, error: null };
      await violationService.updateViolation('1', {});
      expect(fromMock).toHaveBeenCalledWith('external_deductions');
    });
  });

  describe('deleteViolation', () => {
    it('resolves when delete succeeds', async () => {
      tableResults.external_deductions = { data: null, error: null };
      await expect(violationService.deleteViolation('d1')).resolves.toBeUndefined();
    });

    it('throws on Supabase error', async () => {
      tableResults.external_deductions = { data: null, error: new Error('fk') };
      await expect(violationService.deleteViolation('d1')).rejects.toThrow('fk');
    });
  });

  describe('findMatchingAdvanceForFine', () => {
    it('returns matching advance', async () => {
      tableResults.advances = { data: [{ id: 'a1' }], error: null };
      const res = await violationService.findMatchingAdvanceForFine('e1', '2026-03', 10, 100);
      expect(res).toEqual([{ id: 'a1' }]);
    });
  });

  describe('createAdvanceFromFine', () => {
    it('creates advance', async () => {
      tableResults.advances = { data: { id: 'a1' }, error: null };
      const res = await violationService.createAdvanceFromFine({});
      expect(res).toEqual({ id: 'a1' });
    });
  });

  describe('createSingleInstallment', () => {
    it('creates single installment', async () => {
      tableResults.advance_installments = { data: null, error: null };
      await violationService.createSingleInstallment({});
      expect(fromMock).toHaveBeenCalledWith('advance_installments');
    });
  });

  /**
   * Import counting must reflect what the DATABASE accepted, not what the file
   * contained.
   *
   * `upsert(..., { ignoreDuplicates: true })` lets the database skip rows that
   * collide with UNIQUE(violation_number) — an active pending review, or a
   * transferred one whose ledger row is still live. The service used to return
   * `payloads.length`, so an import where every row was skipped reported total
   * success and the operator moved on believing the tickets were queued. The
   * `.select()` on the upsert returns only the rows actually written, which is
   * what these assertions count.
   */
  describe('bulkCreateViolationReviews — import counting', () => {
    const payload = (violationNumber: string) => ({
      violation_number: violationNumber,
      incident_date: '2099-01-01',
      amount: 100,
    }) as never;

    it('reports only the rows the database actually inserted', async () => {
      const attempted = Array.from({ length: 10 }, (_, index) => payload(`T-${index + 1}`));
      tableResults.violation_review_queue = {
        data: Array.from({ length: 7 }, (_, index) => ({ violation_number: `T-${index + 1}` })),
        error: null,
      };

      const result = await violationService.bulkCreateViolationReviews(attempted);

      expect(result.attempted).toBe(10);
      expect(result.inserted).toBe(7);
      expect(result.skipped).toBe(3);
      expect(result.skippedNumbers).toEqual(['T-8', 'T-9', 'T-10']);
    });

    it('never reports success when every row was a duplicate', async () => {
      tableResults.violation_review_queue = { data: [], error: null };

      const result = await violationService.bulkCreateViolationReviews([
        payload('DUP-1'), payload('DUP-2'), payload('DUP-3'),
      ]);

      expect(result.inserted).toBe(0);
      expect(result.skipped).toBe(3);
      expect(result.attempted).not.toBe(result.inserted);
      expect(result.skippedNumbers).toEqual(['DUP-1', 'DUP-2', 'DUP-3']);
    });

    it('reports a clean import when nothing collided', async () => {
      tableResults.violation_review_queue = {
        data: [{ violation_number: 'NEW-1' }, { violation_number: 'NEW-2' }],
        error: null,
      };

      const result = await violationService.bulkCreateViolationReviews([payload('NEW-1'), payload('NEW-2')]);

      expect(result.inserted).toBe(2);
      expect(result.skipped).toBe(0);
      expect(result.skippedNumbers).toEqual([]);
    });

    it('an active pending duplicate is skipped, not counted as imported', async () => {
      tableResults.violation_review_queue = { data: [{ violation_number: 'FRESH-1' }], error: null };

      const result = await violationService.bulkCreateViolationReviews([
        payload('ACTIVE-1'), payload('FRESH-1'),
      ]);

      expect(result.inserted).toBe(1);
      expect(result.skippedNumbers).toEqual(['ACTIVE-1']);
    });

    it('a live transferred violation is skipped, not silently reopened', async () => {
      // Its violation_number is still held because its deduction is live. Only a
      // ghost whose parent was deleted frees the slot.
      tableResults.violation_review_queue = { data: [], error: null };

      const result = await violationService.bulkCreateViolationReviews([payload('LIVE-TRANSFERRED')]);

      expect(result.inserted).toBe(0);
      expect(result.skippedNumbers).toEqual(['LIVE-TRANSFERRED']);
    });

    it('a ticket freed by the legacy ghost cleanup imports successfully', async () => {
      tableResults.violation_review_queue = { data: [{ violation_number: 'GHOST-FREED' }], error: null };

      const result = await violationService.bulkCreateViolationReviews([payload('GHOST-FREED')]);

      expect(result.inserted).toBe(1);
      expect(result.skipped).toBe(0);
    });

    it('leaves unrelated violations out of the skipped report entirely', async () => {
      tableResults.violation_review_queue = {
        data: [{ violation_number: 'A' }, { violation_number: 'C' }],
        error: null,
      };

      const result = await violationService.bulkCreateViolationReviews([
        payload('A'), payload('B'), payload('C'),
      ]);

      expect(result.inserted).toBe(2);
      expect(result.skippedNumbers).toEqual(['B']);
    });

    it('throws instead of reporting an import when the database rejects the write', async () => {
      tableResults.violation_review_queue = { data: null, error: new Error('rls denied') };

      await expect(violationService.bulkCreateViolationReviews([payload('X-1')])).rejects.toThrow('rls denied');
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

describe('violationService full reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getViolations returns every fine instead of the newest 500, newest first', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable(idRows(1200), calls));

    await expect(violationService.getViolations()).resolves.toHaveLength(1200);

    expect(callsTo(calls, 'order')).toContainEqual(['created_at', { ascending: false }]);
    expect(callsTo(calls, 'order')).toContainEqual(['id', { ascending: false }]);
    expect(callsTo(calls, 'limit')).toEqual([]);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });

  it('getExistingViolationNumbers sees ticket numbers past the 1000-row cap in every table', async () => {
    const calls: Record<string, RecordedCall[]> = {};
    const numbers = (prefix: string) =>
      Array.from({ length: 1001 }, (_, index) => ({ violation_number: `${prefix}-${index}` }));
    fromMock.mockImplementation((table: string) => {
      calls[table] ??= [];
      return pagedTable(numbers(table), calls[table]);
    });

    const existing = await violationService.getExistingViolationNumbers();

    expect(existing.size).toBe(3003);
    expect(existing.has('rental_violation_charges-1000')).toBe(true);
    for (const table of ['external_deductions', 'violation_review_queue', 'rental_violation_charges']) {
      expect(callsTo(calls[table], 'order')).toContainEqual(['id']);
      expect(callsTo(calls[table], 'range')).toEqual([[0, 999], [1000, 1999]]);
    }
  });
});

describe('violationService chunked writes', () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `id-${i}`);

  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    // Earlier suites swap the implementation; restore the table-driven default.
    fromMock.mockImplementation((table: string) => createQueryBuilder(tableResults[table] ?? { data: null, error: null }));
  });

  it.each([
    ['updateRentalViolationChargeStatus', 'rental_violation_charges', (list: string[]) => violationService.updateRentalViolationChargeStatus(list, 'settled')],
    ['deleteRentalViolationCharges', 'rental_violation_charges', (list: string[]) => violationService.deleteRentalViolationCharges(list)],
    ['deleteViolationReviews', 'violation_review_queue', (list: string[]) => violationService.deleteViolationReviews(list)],
  ])('%s does nothing for an empty id list', async (_name, _table, run) => {
    await run([]);

    expect(fromMock).not.toHaveBeenCalled();
  });

  it.each([
    ['updateRentalViolationChargeStatus', 'rental_violation_charges', (list: string[]) => violationService.updateRentalViolationChargeStatus(list, 'due')],
    ['deleteRentalViolationCharges', 'rental_violation_charges', (list: string[]) => violationService.deleteRentalViolationCharges(list)],
    ['deleteViolationReviews', 'violation_review_queue', (list: string[]) => violationService.deleteViolationReviews(list)],
  ])('%s splits 250 ids into three requests of at most 100', async (_name, table, run) => {
    tableResults[table] = { data: null, error: null };

    await run(ids(250));

    expect(fromMock.mock.calls.filter(([name]) => name === table)).toHaveLength(3);
  });

  it.each([
    ['updateRentalViolationChargeStatus', 'rental_violation_charges', (list: string[]) => violationService.updateRentalViolationChargeStatus(list, 'invoiced')],
    ['deleteRentalViolationCharges', 'rental_violation_charges', (list: string[]) => violationService.deleteRentalViolationCharges(list)],
    ['deleteViolationReviews', 'violation_review_queue', (list: string[]) => violationService.deleteViolationReviews(list)],
  ])('%s throws a service error when a chunk fails', async (_name, table, run) => {
    tableResults[table] = { data: null, error: { message: 'write denied' } };

    await expect(run(['a'])).rejects.toBeInstanceOf(ServiceError);
  });
});
