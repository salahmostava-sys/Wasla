import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';
import type { SalaryApprovalRecord } from './salaryService';

// salaryDataService is a facade over other services, so the collaborators are mocked
// rather than the database. `monthStartEnd` is deliberately NOT mocked — the real
// calendar maths is what decides the fuel window, so it is exercised for real. That
// pulls in employeeActivityService, which imports the Supabase client, hence the
// shared client mock below.
const {
  tableResults,
  fromMock,
  logErrorMock,
  employeeServiceMock,
  orderServiceMock,
  appServiceMock,
  fuelServiceMock,
  salaryServiceMock,
  advanceServiceMock,
  externalDeductionServiceMock,
  performanceServiceMock,
} = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }),
    ),
    logErrorMock: vi.fn(),
    employeeServiceMock: { getActiveForSalaryContext: vi.fn() },
    orderServiceMock: { getSalaryContextOrdersByMonth: vi.fn() },
    appServiceMock: { getActiveWithSalarySchemes: vi.fn() },
    fuelServiceMock: { getMonthlyDailyMileage: vi.fn() },
    salaryServiceMock: {
      calculateSalaryForEmployeeMonth: vi.fn(),
      calculateSalaryForMonth: vi.fn(),
      getSalaryPreviewForMonth: vi.fn(),
      getMonthRecordsForSalaryContext: vi.fn(),
      upsertMany: vi.fn(),
      delete: vi.fn(),
      approveSalaryRecords: vi.fn(),
      getRecordVersion: vi.fn(),
      unapproveSalaryRecord: vi.fn(),
    },
    advanceServiceMock: {
      getActiveAndPausedForSalaryContext: vi.fn(),
      markInstallmentsDeducted: vi.fn(),
      getInstallmentsByIds: vi.fn(),
      getAdvanceInstallmentStatuses: vi.fn(),
      markAdvanceCompleted: vi.fn(),
      getMonthInstallmentsForAdvances: vi.fn(),
      getPendingInstallmentsForAdvances: vi.fn(),
    },
    externalDeductionServiceMock: { getApprovedByMonth: vi.fn() },
    performanceServiceMock: { captureSalaryMonthSnapshot: vi.fn() },
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock('@shared/lib/logger', () => ({
  logError: logErrorMock,
}));

vi.mock('@services/employeeService', () => ({ employeeService: employeeServiceMock }));
vi.mock('@services/orderService', () => ({ orderService: orderServiceMock }));
vi.mock('@services/appService', () => ({ appService: appServiceMock }));
vi.mock('@services/fuelService', () => ({ fuelService: fuelServiceMock }));
vi.mock('@services/salaryService', () => ({ salaryService: salaryServiceMock }));
vi.mock('@services/advanceService', () => ({ advanceService: advanceServiceMock }));
vi.mock('@services/externalDeductionService', () => ({
  externalDeductionService: externalDeductionServiceMock,
}));
vi.mock('@services/performanceService', () => ({ performanceService: performanceServiceMock }));

import { salaryDataService } from './salaryDataService';

const OPTIONAL_FAILURE_PREFIX = '[salaryDataService.getMonthlyContext] optional source failed';

function primeContextSources() {
  employeeServiceMock.getActiveForSalaryContext.mockResolvedValue([{ id: 'emp-1' }]);
  orderServiceMock.getSalaryContextOrdersByMonth.mockResolvedValue([{ id: 'ord-1' }]);
  appServiceMock.getActiveWithSalarySchemes.mockResolvedValue([{ id: 'app-1' }]);
  salaryServiceMock.getMonthRecordsForSalaryContext.mockResolvedValue([{ id: 'rec-1' }]);
  externalDeductionServiceMock.getApprovedByMonth.mockResolvedValue([{ id: 'ext-1' }]);
  fuelServiceMock.getMonthlyDailyMileage.mockResolvedValue([{ id: 'fuel-1' }]);
  advanceServiceMock.getActiveAndPausedForSalaryContext.mockResolvedValue([{ id: 'adv-1' }]);
}

describe('salaryDataService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    primeContextSources();
  });

  describe('getMonthlyContext', () => {
    it('maps every source onto its documented key and always reports empty attendance', async () => {
      const context = await salaryDataService.getMonthlyContext('2026-03');

      expect(context).toEqual({
        employees: [{ id: 'emp-1' }],
        extRes: [{ id: 'ext-1' }],
        orders: [{ id: 'ord-1' }],
        appsWithSchemeRes: [{ id: 'app-1' }],
        attendanceRows: [],
        fuelRes: [{ id: 'fuel-1' }],
        savedRecords: [{ id: 'rec-1' }],
        allAdvances: [{ id: 'adv-1' }],
      });
    });

    it('hands each caller its own attendance array instead of a shared one', async () => {
      const first = await salaryDataService.getMonthlyContext('2026-03');
      const second = await salaryDataService.getMonthlyContext('2026-03');

      expect(first.attendanceRows).not.toBe(second.attendanceRows);
    });

    it.each([
      ['2026-02', '2026-02-01', '2026-02-28'],
      ['2024-02', '2024-02-01', '2024-02-29'],
      ['2025-12', '2025-12-01', '2025-12-31'],
      ['2026-01', '2026-01-01', '2026-01-31'],
      ['2026-04', '2026-04-01', '2026-04-30'],
    ])('derives the %s fuel window from the real calendar month', async (month, start, end) => {
      await salaryDataService.getMonthlyContext(month);

      expect(fuelServiceMock.getMonthlyDailyMileage).toHaveBeenCalledWith(start, end);
    });

    it('passes the raw month key to month-scoped sources and no arguments to the rest', async () => {
      await salaryDataService.getMonthlyContext('2026-03');

      expect(orderServiceMock.getSalaryContextOrdersByMonth).toHaveBeenCalledWith('2026-03');
      expect(salaryServiceMock.getMonthRecordsForSalaryContext).toHaveBeenCalledWith('2026-03');
      expect(externalDeductionServiceMock.getApprovedByMonth).toHaveBeenCalledWith('2026-03');
      expect(employeeServiceMock.getActiveForSalaryContext).toHaveBeenCalledWith();
      expect(appServiceMock.getActiveWithSalarySchemes).toHaveBeenCalledWith();
      expect(advanceServiceMock.getActiveAndPausedForSalaryContext).toHaveBeenCalledWith();
    });

    it('keeps the base grid intact when an optional source rejects', async () => {
      const failure = new Error('external deductions unavailable');
      externalDeductionServiceMock.getApprovedByMonth.mockRejectedValue(failure);

      const context = await salaryDataService.getMonthlyContext('2026-03');

      expect(context.extRes).toEqual([]);
      expect(context.employees).toEqual([{ id: 'emp-1' }]);
      expect(context.fuelRes).toEqual([{ id: 'fuel-1' }]);
      expect(context.allAdvances).toEqual([{ id: 'adv-1' }]);
      expect(logErrorMock).toHaveBeenCalledWith(
        `${OPTIONAL_FAILURE_PREFIX}: external_deductions`,
        failure,
        { level: 'warn' },
      );
    });

    it('degrades every optional source independently and warns once per label', async () => {
      const extFailure = new Error('ext down');
      const fuelFailure = new Error('fuel down');
      const advanceFailure = new Error('advances down');
      externalDeductionServiceMock.getApprovedByMonth.mockRejectedValue(extFailure);
      fuelServiceMock.getMonthlyDailyMileage.mockRejectedValue(fuelFailure);
      advanceServiceMock.getActiveAndPausedForSalaryContext.mockRejectedValue(advanceFailure);

      const context = await salaryDataService.getMonthlyContext('2026-03');

      expect(context.extRes).toEqual([]);
      expect(context.fuelRes).toEqual([]);
      expect(context.allAdvances).toEqual([]);
      expect(context.savedRecords).toEqual([{ id: 'rec-1' }]);
      expect(logErrorMock).toHaveBeenCalledTimes(3);
      expect(logErrorMock).toHaveBeenCalledWith(
        `${OPTIONAL_FAILURE_PREFIX}: vehicle_mileage_daily`,
        fuelFailure,
        { level: 'warn' },
      );
      expect(logErrorMock).toHaveBeenCalledWith(
        `${OPTIONAL_FAILURE_PREFIX}: advances`,
        advanceFailure,
        { level: 'warn' },
      );
    });

    it('rejects and never issues the optional batch when a required source fails', async () => {
      employeeServiceMock.getActiveForSalaryContext.mockRejectedValue(new Error('employees down'));

      await expect(salaryDataService.getMonthlyContext('2026-03')).rejects.toThrow('employees down');

      expect(externalDeductionServiceMock.getApprovedByMonth).not.toHaveBeenCalled();
      expect(fuelServiceMock.getMonthlyDailyMileage).not.toHaveBeenCalled();
      expect(advanceServiceMock.getActiveAndPausedForSalaryContext).not.toHaveBeenCalled();
      expect(logErrorMock).not.toHaveBeenCalled();
    });

    it('does not swallow a failure from the saved-records source', async () => {
      salaryServiceMock.getMonthRecordsForSalaryContext.mockRejectedValue(new Error('records down'));

      await expect(salaryDataService.getMonthlyContext('2026-03')).rejects.toThrow('records down');
      expect(logErrorMock).not.toHaveBeenCalled();
    });

    it('waits for the required batch before starting the optional batch', async () => {
      let releaseEmployees: ((rows: Array<{ id: string }>) => void) | undefined;
      const gatedEmployees = new Promise<Array<{ id: string }>>((resolve) => {
        releaseEmployees = resolve;
      });
      employeeServiceMock.getActiveForSalaryContext.mockReturnValue(gatedEmployees);

      const pending = salaryDataService.getMonthlyContext('2026-03');
      await Promise.resolve();

      expect(orderServiceMock.getSalaryContextOrdersByMonth).toHaveBeenCalledTimes(1);
      expect(advanceServiceMock.getActiveAndPausedForSalaryContext).not.toHaveBeenCalled();

      releaseEmployees?.([{ id: 'emp-9' }]);
      const context = await pending;

      expect(advanceServiceMock.getActiveAndPausedForSalaryContext).toHaveBeenCalledTimes(1);
      expect(context.employees).toEqual([{ id: 'emp-9' }]);
    });

    it('forwards nullish payloads verbatim — only rejections become empty arrays', async () => {
      employeeServiceMock.getActiveForSalaryContext.mockResolvedValue(null);
      salaryServiceMock.getMonthRecordsForSalaryContext.mockResolvedValue(undefined);
      fuelServiceMock.getMonthlyDailyMileage.mockResolvedValue(null);

      const context = await salaryDataService.getMonthlyContext('2026-03');

      expect(context.employees).toBeNull();
      expect(context.savedRecords).toBeUndefined();
      expect(context.fuelRes).toBeNull();
      expect(logErrorMock).not.toHaveBeenCalled();
    });
  });

  describe('calculateSalaryForEmployeeMonth', () => {
    it('applies cash / zero / null defaults and returns the engine payload', async () => {
      salaryServiceMock.calculateSalaryForEmployeeMonth.mockResolvedValue({ net_salary: 4200 });

      const result = await salaryDataService.calculateSalaryForEmployeeMonth('emp-1', '2026-03');

      expect(salaryServiceMock.calculateSalaryForEmployeeMonth).toHaveBeenCalledWith(
        'emp-1',
        '2026-03',
        'cash',
        0,
        null,
      );
      expect(result).toEqual({ net_salary: 4200 });
    });

    it('forwards explicit arguments positionally, including a falsy empty note', async () => {
      salaryServiceMock.calculateSalaryForEmployeeMonth.mockResolvedValue({ net_salary: 0 });

      await salaryDataService.calculateSalaryForEmployeeMonth('emp-1', '2026-03', 'bank', 150.5, '');

      expect(salaryServiceMock.calculateSalaryForEmployeeMonth).toHaveBeenCalledWith(
        'emp-1',
        '2026-03',
        'bank',
        150.5,
        '',
      );
    });

    it('restores the defaults when optional arguments are explicitly undefined', async () => {
      salaryServiceMock.calculateSalaryForEmployeeMonth.mockResolvedValue(null);

      await salaryDataService.calculateSalaryForEmployeeMonth(
        'emp-1',
        '2026-03',
        undefined,
        undefined,
        undefined,
      );

      expect(salaryServiceMock.calculateSalaryForEmployeeMonth).toHaveBeenCalledWith(
        'emp-1',
        '2026-03',
        'cash',
        0,
        null,
      );
    });

    it('propagates engine failures to the caller', async () => {
      salaryServiceMock.calculateSalaryForEmployeeMonth.mockRejectedValue(new Error('engine down'));

      await expect(
        salaryDataService.calculateSalaryForEmployeeMonth('emp-1', '2026-03'),
      ).rejects.toThrow('engine down');
    });
  });

  describe('calculateSalaryForMonth', () => {
    it('converts the positional arguments into the named RPC params', async () => {
      salaryServiceMock.calculateSalaryForMonth.mockResolvedValue({ processed: 12 });

      const result = await salaryDataService.calculateSalaryForMonth('2026-03');

      expect(salaryServiceMock.calculateSalaryForMonth).toHaveBeenCalledWith({
        monthYear: '2026-03',
        paymentMethod: 'cash',
      });
      expect(result).toEqual({ processed: 12 });
    });

    it('keeps an explicit payment method instead of the cash default', async () => {
      salaryServiceMock.calculateSalaryForMonth.mockResolvedValue(null);

      await salaryDataService.calculateSalaryForMonth('2026-03', 'bank');

      expect(salaryServiceMock.calculateSalaryForMonth).toHaveBeenCalledWith({
        monthYear: '2026-03',
        paymentMethod: 'bank',
      });
    });

    it('propagates month-run failures', async () => {
      salaryServiceMock.calculateSalaryForMonth.mockRejectedValue(new Error('month run failed'));

      await expect(salaryDataService.calculateSalaryForMonth('2026-03')).rejects.toThrow(
        'month run failed',
      );
    });
  });

  describe('getSalaryPreviewForMonth', () => {
    it('returns the preview rows untouched', async () => {
      const rows = [{ employee_id: 'emp-1', net_salary: 3000 }];
      salaryServiceMock.getSalaryPreviewForMonth.mockResolvedValue(rows);

      const result = await salaryDataService.getSalaryPreviewForMonth('2026-03');

      expect(salaryServiceMock.getSalaryPreviewForMonth).toHaveBeenCalledWith('2026-03');
      expect(result).toBe(rows);
    });

    it('does not convert a preview failure into an empty list', async () => {
      salaryServiceMock.getSalaryPreviewForMonth.mockRejectedValue(new Error('preview failed'));

      await expect(salaryDataService.getSalaryPreviewForMonth('2026-03')).rejects.toThrow(
        'preview failed',
      );
    });
  });

  describe('upsertSalaryRecord', () => {
    it('wraps a single record in a batch and discards the delegate payload', async () => {
      salaryServiceMock.upsertMany.mockResolvedValue([{ id: 'rec-1' }]);
      const record = { employee_id: 'emp-1', month_year: '2026-03', net_salary: 4200 };

      const result = await salaryDataService.upsertSalaryRecord(record);

      expect(salaryServiceMock.upsertMany).toHaveBeenCalledWith([record]);
      expect(result).toBeUndefined();
    });

    it('propagates upsert failures', async () => {
      salaryServiceMock.upsertMany.mockRejectedValue(new Error('upsert failed'));

      await expect(salaryDataService.upsertSalaryRecord({ id: 'rec-1' })).rejects.toThrow(
        'upsert failed',
      );
    });
  });

  describe('upsertSalaryRecords', () => {
    it('forwards the batch as-is and resolves to undefined', async () => {
      salaryServiceMock.upsertMany.mockResolvedValue([{ id: 'rec-1' }, { id: 'rec-2' }]);
      const records = [{ employee_id: 'emp-1' }, { employee_id: 'emp-2' }];

      const result = await salaryDataService.upsertSalaryRecords(records);

      expect(salaryServiceMock.upsertMany).toHaveBeenCalledWith(records);
      expect(result).toBeUndefined();
    });

    it('still calls the delegate for an empty batch (no short circuit)', async () => {
      salaryServiceMock.upsertMany.mockResolvedValue([]);

      await salaryDataService.upsertSalaryRecords([]);

      expect(salaryServiceMock.upsertMany).toHaveBeenCalledWith([]);
    });
  });

  describe('delete', () => {
    it('forwards the id and resolves to undefined', async () => {
      salaryServiceMock.delete.mockResolvedValue({ id: 'rec-1' });

      const result = await salaryDataService.delete('rec-1');

      expect(salaryServiceMock.delete).toHaveBeenCalledWith('rec-1');
      expect(result).toBeUndefined();
    });

    it('propagates delete failures', async () => {
      salaryServiceMock.delete.mockRejectedValue(new Error('delete failed'));

      await expect(salaryDataService.delete('rec-1')).rejects.toThrow('delete failed');
    });
  });

  describe('approval helpers', () => {
    const approvalRecord: SalaryApprovalRecord = {
      employee_id: 'emp-1',
      month_year: '2026-03',
      base_salary: 4000,
      allowances: 200,
      attendance_deduction: 0,
      advance_deduction: 250,
      external_deduction: 0,
      manual_deduction: 0,
      net_salary: 3950,
      payment_method: 'bank',
      sheet_snapshot: { rows: 1 },
      expected_version: 0,
    };

    it('returns the approval result rather than swallowing it', async () => {
      salaryServiceMock.approveSalaryRecords.mockResolvedValue({ conflicts: ['emp-2'] });

      const result = await salaryDataService.approveSalaryRecords([approvalRecord]);

      expect(salaryServiceMock.approveSalaryRecords).toHaveBeenCalledWith([approvalRecord]);
      expect(result).toEqual({ conflicts: ['emp-2'] });
    });

    it('returns version zero unchanged instead of coercing the falsy value', async () => {
      salaryServiceMock.getRecordVersion.mockResolvedValue(0);

      await expect(salaryDataService.getRecordVersion('emp-1', '2026-03')).resolves.toBe(0);
      expect(salaryServiceMock.getRecordVersion).toHaveBeenCalledWith('emp-1', '2026-03');
    });

    it('forwards the expected version for optimistic-locked unapproval', async () => {
      salaryServiceMock.unapproveSalaryRecord.mockResolvedValue({ success: false });

      const result = await salaryDataService.unapproveSalaryRecord('emp-1', '2026-03', 0);

      expect(salaryServiceMock.unapproveSalaryRecord).toHaveBeenCalledWith('emp-1', '2026-03', 0);
      expect(result).toEqual({ success: false });
    });
  });

  describe('captureMonthSnapshot', () => {
    it('returns the snapshot payload from performanceService', async () => {
      performanceServiceMock.captureSalaryMonthSnapshot.mockResolvedValue({ captured: 7 });

      const result = await salaryDataService.captureMonthSnapshot('2026-03');

      expect(performanceServiceMock.captureSalaryMonthSnapshot).toHaveBeenCalledWith('2026-03');
      expect(result).toEqual({ captured: 7 });
    });
  });

  describe('advance installment helpers', () => {
    it('returns installment reads from advanceService', async () => {
      advanceServiceMock.getInstallmentsByIds.mockResolvedValue([{ id: 'inst-1' }]);
      advanceServiceMock.getAdvanceInstallmentStatuses.mockResolvedValue([{ status: 'pending' }]);
      advanceServiceMock.getMonthInstallmentsForAdvances.mockResolvedValue([{ id: 'inst-2' }]);
      advanceServiceMock.getPendingInstallmentsForAdvances.mockResolvedValue([]);

      await expect(salaryDataService.getInstallmentsByIds(['inst-1'])).resolves.toEqual([
        { id: 'inst-1' },
      ]);
      await expect(salaryDataService.getAdvanceInstallmentStatuses('adv-1')).resolves.toEqual([
        { status: 'pending' },
      ]);
      await expect(
        salaryDataService.getMonthInstallmentsForAdvances('2026-03', ['adv-1']),
      ).resolves.toEqual([{ id: 'inst-2' }]);
      await expect(salaryDataService.getPendingInstallmentsForAdvances([])).resolves.toEqual([]);

      expect(advanceServiceMock.getInstallmentsByIds).toHaveBeenCalledWith(['inst-1']);
      expect(advanceServiceMock.getAdvanceInstallmentStatuses).toHaveBeenCalledWith('adv-1');
      expect(advanceServiceMock.getMonthInstallmentsForAdvances).toHaveBeenCalledWith('2026-03', [
        'adv-1',
      ]);
      expect(advanceServiceMock.getPendingInstallmentsForAdvances).toHaveBeenCalledWith([]);
    });

    it('forwards installment writes with their arguments in order', async () => {
      advanceServiceMock.markInstallmentsDeducted.mockResolvedValue({ updated: 2 });
      advanceServiceMock.markAdvanceCompleted.mockResolvedValue({ id: 'adv-1' });

      const deducted = await salaryDataService.markInstallmentsDeducted(
        ['inst-1', 'inst-2'],
        '2026-03-31T21:00:00.000Z',
      );
      const completed = await salaryDataService.markAdvanceCompleted('adv-1');

      expect(advanceServiceMock.markInstallmentsDeducted).toHaveBeenCalledWith(
        ['inst-1', 'inst-2'],
        '2026-03-31T21:00:00.000Z',
      );
      expect(deducted).toEqual({ updated: 2 });
      expect(completed).toEqual({ id: 'adv-1' });
    });

    it('propagates installment write failures', async () => {
      advanceServiceMock.markInstallmentsDeducted.mockRejectedValue(new Error('mark failed'));

      await expect(
        salaryDataService.markInstallmentsDeducted(['inst-1'], '2026-03-31T21:00:00.000Z'),
      ).rejects.toThrow('mark failed');
    });
  });
});
