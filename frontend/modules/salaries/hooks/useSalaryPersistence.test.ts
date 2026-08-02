import { describe, expect, it, vi } from 'vitest';
import { ServiceError } from '@services/serviceError';
import { approveWithVersionConflictRetry, isVersionConflictError } from './useSalaryPersistence';
import type { SalaryApprovalResult } from '@services/salaryService';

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
