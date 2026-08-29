import { describe, expect, it, vi } from 'vitest';
import { ServiceError } from '@services/serviceError';
import {
  approveWithVersionConflictRetry,
  approvalRecordFromSource,
  isVersionConflictError,
  retryApprovalWithFreshRecords,
} from './useSalaryPersistence';
import type { SalaryApprovalResult, SalaryApprovalSourceRecord } from '@services/salaryService';

const versionConflictError = (code = 'PT409') =>
  new ServiceError('stale', { code, message: 'stale' });

describe('isVersionConflictError', () => {
  it.each(['PT409', '40001'])(
    'recognises salary approval conflict code %s during the rollout',
    (code) => {
      expect(isVersionConflictError(versionConflictError(code))).toBe(true);
      expect(isVersionConflictError({ code, message: 'stale' })).toBe(true);
    },
  );

  it('rejects other error codes and plain errors', () => {
    expect(isVersionConflictError(new ServiceError('nope', { code: '23505' }))).toBe(false);
    expect(isVersionConflictError(new Error('unrelated'))).toBe(false);
    expect(isVersionConflictError(null)).toBe(false);
  });
});

describe('approveWithVersionConflictRetry', () => {
  const result: SalaryApprovalResult[] = [{ employee_id: 'emp-1', id: 'row-1', version: 2 }];

  it('returns the first attempt result without retrying when it succeeds', async () => {
    const attempt = vi.fn().mockResolvedValue(result);
    const retry = vi.fn();

    const outcome = await approveWithVersionConflictRetry(attempt, retry);

    expect(outcome).toBe(result);
    expect(retry).not.toHaveBeenCalled();
  });

  it('retries exactly once after an HTTP conflict and returns the retry result', async () => {
    const attempt = vi.fn().mockRejectedValue(versionConflictError());
    const retry = vi.fn().mockResolvedValue(result);

    const outcome = await approveWithVersionConflictRetry(attempt, retry);

    expect(outcome).toBe(result);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('propagates a non-conflict error without retrying', async () => {
    const otherError = new ServiceError('permission denied', { code: '42501' });
    const attempt = vi.fn().mockRejectedValue(otherError);
    const retry = vi.fn();

    await expect(approveWithVersionConflictRetry(attempt, retry)).rejects.toBe(otherError);
    expect(retry).not.toHaveBeenCalled();
  });

  it('propagates the error if the retry itself fails, without a third attempt', async () => {
    const secondError = versionConflictError();
    const attempt = vi.fn().mockRejectedValue(versionConflictError());
    const retry = vi.fn().mockRejectedValue(secondError);

    await expect(approveWithVersionConflictRetry(attempt, retry)).rejects.toBe(secondError);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe('retryApprovalWithFreshRecords', () => {
  it('uses a recalculation that occurs between the conflicted attempt and retry', async () => {
    const events: string[] = [];
    const recalculatedRecord: SalaryApprovalSourceRecord = {
      employee_id: 'emp-1',
      month_year: '2026-03',
      base_salary: 5300,
      allowances: 250,
      attendance_deduction: 100,
      advance_deduction: 200,
      external_deduction: 75,
      manual_deduction: 25,
      net_salary: 5150,
      payment_method: 'bank',
      sheet_snapshot: null,
      version: 8,
    };
    const retryApproval = vi.fn().mockResolvedValue([
      { employee_id: 'emp-1', id: 'row-1', version: 9 },
    ]);

    await approveWithVersionConflictRetry(
      async () => { throw versionConflictError(); },
      () => retryApprovalWithFreshRecords(
        async () => { events.push('recalculate'); },
        async () => { events.push('reload'); return [recalculatedRecord]; },
        (record) => approvalRecordFromSource(record, { netSalary: 4900 }),
        retryApproval,
      ),
    );

    expect(events).toEqual(['recalculate', 'reload']);
    expect(retryApproval).toHaveBeenCalledWith([expect.objectContaining({
      base_salary: 5300,
      net_salary: 5150,
      expected_version: 8,
    })]);
    expect(retryApproval.mock.calls[0][0][0]).not.toHaveProperty('version');
  });
});

describe('approvalRecordFromSource', () => {
  it('preserves exact installment identity from the fallback for partial snapshots', () => {
    const source: SalaryApprovalSourceRecord = {
      employee_id: 'emp-1',
      month_year: '2026-03',
      base_salary: 5300,
      allowances: 250,
      attendance_deduction: 100,
      advance_deduction: 200,
      external_deduction: 75,
      manual_deduction: 25,
      net_salary: 5150,
      payment_method: 'bank',
      sheet_snapshot: { netSalary: 5150 },
      version: 8,
    };
    const fallbackSnapshot = {
      netSalary: 5150,
      advanceInstallmentIds: ['installment-1'],
    };

    expect(approvalRecordFromSource(source, fallbackSnapshot).sheet_snapshot)
      .toEqual(fallbackSnapshot);
  });
});
