import { describe, expect, it, vi } from 'vitest';
import type { SalaryApprovalRecord, SalaryApprovalResult } from './salaryService';
import {
  approveSalaryRecordsInBatches,
} from './salaryApprovalBatches';
import { MAX_SALARY_APPROVAL_BATCH_SIZE } from './salaryApprovalContract';

const record = (index: number): SalaryApprovalRecord => ({
  employee_id: `employee-${index}`,
  month_year: '2026-08',
  base_salary: 1,
  allowances: 0,
  attendance_deduction: 0,
  advance_deduction: 0,
  external_deduction: 0,
  manual_deduction: 0,
  net_salary: 1,
  payment_method: 'cash',
  sheet_snapshot: {},
  expected_version: null,
});

const approved = (batch: SalaryApprovalRecord[]): SalaryApprovalResult[] => batch.map((item) => ({
  employee_id: item.employee_id,
  id: `saved-${item.employee_id}`,
  version: 1,
}));

describe('approveSalaryRecordsInBatches', () => {
  it.each([0, 1, 499, 500, 501, 1000, 1001, 1200])(
    'handles the %i-record boundary',
    async (count) => {
      const approveBatch = vi.fn(async (batch: SalaryApprovalRecord[]) => approved(batch));

      const result = await approveSalaryRecordsInBatches(
        Array.from({ length: count }, (_, index) => record(index)),
        approveBatch,
      );

      const expectedBatchCount = Math.ceil(count / MAX_SALARY_APPROVAL_BATCH_SIZE);
      expect(approveBatch).toHaveBeenCalledTimes(expectedBatchCount);
      expect(approveBatch.mock.calls.map(([batch]) => batch.length)).toEqual(
        count === 0 ? [] : Array.from({ length: expectedBatchCount }, (_, index) =>
          index === expectedBatchCount - 1
            ? count - index * MAX_SALARY_APPROVAL_BATCH_SIZE
            : MAX_SALARY_APPROVAL_BATCH_SIZE,
        ),
      );
      expect(result.completed).toBe(count);
      expect(result.failedBatchIndex).toBeNull();
    },
  );

  it('does not start the next batch until the previous batch resolves', async () => {
    let resolveFirst!: (value: SalaryApprovalResult[]) => void;
    const firstBatch = new Promise<SalaryApprovalResult[]>((resolve) => {
      resolveFirst = resolve;
    });
    const started: number[] = [];
    const approveBatch = vi.fn((batch: SalaryApprovalRecord[]) => {
      started.push(batch.length);
      return started.length === 1 ? firstBatch : Promise.resolve(approved(batch));
    });

    const operation = approveSalaryRecordsInBatches(
      Array.from({ length: 501 }, (_, index) => record(index)),
      approveBatch,
    );

    await Promise.resolve();
    expect(started).toEqual([500]);
    expect(approveBatch).toHaveBeenCalledTimes(1);

    resolveFirst(approved(Array.from({ length: 500 }, (_, index) => record(index))));
    await operation;
    expect(started).toEqual([500, 1]);
  });

  it('stops after a later failure and returns successful earlier records', async () => {
    const approveBatch = vi.fn()
      .mockResolvedValueOnce(approved(Array.from({ length: 500 }, (_, index) => record(index))))
      .mockRejectedValueOnce(new Error('second batch failed'))
      .mockResolvedValueOnce([]);

    const result = await approveSalaryRecordsInBatches(
      Array.from({ length: 1001 }, (_, index) => record(index)),
      approveBatch,
    );

    expect(approveBatch).toHaveBeenCalledTimes(2);
    expect(result.completed).toBe(500);
    expect(result.approvedRecords).toHaveLength(500);
    expect(result.failedBatchIndex).toBe(1);
    expect(result.failedBatchSize).toBe(500);
    expect(result.error).toBeInstanceOf(Error);
  });
});
