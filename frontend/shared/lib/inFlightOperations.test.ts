import { describe, expect, it, vi } from 'vitest';
import {
  hasInFlightOperation,
  hasInFlightOperationWithPrefix,
  runInFlightOperation,
} from './inFlightOperations';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('runInFlightOperation', () => {
  it('executes one operation when the same key is invoked twice while pending', async () => {
    const pending = deferred<string>();
    const operation = vi.fn(() => pending.promise);

    const first = runInFlightOperation('approveSalary:salary-a', operation);
    const duplicate = await runInFlightOperation('approveSalary:salary-a', operation);

    expect(operation).toHaveBeenCalledTimes(1);
    expect(duplicate).toEqual({ started: false });

    pending.resolve('approved');
    await expect(first).resolves.toEqual({ started: true, value: 'approved' });
  });

  it('releases the key after success so a later operation can run', async () => {
    const operation = vi.fn().mockResolvedValue('saved');

    await runInFlightOperation('saveSalary:salary-a', operation);
    await runInFlightOperation('saveSalary:salary-a', operation);

    expect(operation).toHaveBeenCalledTimes(2);
    expect(hasInFlightOperation('saveSalary:salary-a')).toBe(false);
  });

  it('releases the key after error so a legitimate retry can run', async () => {
    const failure = new Error('network failed');
    const operation = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce('saved');

    await expect(runInFlightOperation('delete:employee-a', operation)).rejects.toBe(failure);
    await expect(runInFlightOperation('delete:employee-a', operation)).resolves.toEqual({
      started: true,
      value: 'saved',
    });

    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('does not block a different entity and exposes active prefixes', async () => {
    const salaryA = deferred<void>();
    const salaryB = deferred<void>();

    const first = runInFlightOperation('salaryMutation:salary-a', () => salaryA.promise);
    const second = runInFlightOperation('salaryMutation:salary-b', () => salaryB.promise);

    expect(hasInFlightOperation('salaryMutation:salary-a')).toBe(true);
    expect(hasInFlightOperation('salaryMutation:salary-b')).toBe(true);
    expect(hasInFlightOperationWithPrefix('salaryMutation:')).toBe(true);

    salaryA.resolve();
    salaryB.resolve();
    await Promise.all([first, second]);
  });
});
