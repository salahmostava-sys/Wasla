import { describe, expect, it, vi } from 'vitest';
import { runSerializedOperation } from './serializedOperations';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

describe('runSerializedOperation', () => {
  it('serializes payroll draft saves for the same month', async () => {
    const first = deferred<void>();
    const second = deferred<void>();
    const save = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const firstRun = runSerializedOperation('salaryDraft:user:2026-08', save);
    const secondRun = runSerializedOperation('salaryDraft:user:2026-08', save);
    await Promise.resolve();
    await Promise.resolve();

    expect(save).toHaveBeenCalledTimes(1);
    first.resolve();
    await firstRun;
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(2);
    second.resolve();
    await secondRun;
  });

  it('releases a failed queue so a later payroll save can run', async () => {
    const failure = deferred<void>();
    const save = vi.fn()
      .mockReturnValueOnce(failure.promise)
      .mockResolvedValueOnce(undefined);

    const firstRun = runSerializedOperation('salaryDraft:user:2026-09', save);
    const secondRun = runSerializedOperation('salaryDraft:user:2026-09', save);
    await Promise.resolve();
    failure.reject(new Error('save failed'));

    await expect(firstRun).rejects.toThrow('save failed');
    await expect(secondRun).resolves.toBeUndefined();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('allows different months to save concurrently', async () => {
    const august = deferred<void>();
    const september = deferred<void>();
    const saveAugust = vi.fn(() => august.promise);
    const saveSeptember = vi.fn(() => september.promise);

    const augustRun = runSerializedOperation('salaryDraft:user:2026-08', saveAugust);
    const septemberRun = runSerializedOperation('salaryDraft:user:2026-09', saveSeptember);
    await Promise.resolve();
    await Promise.resolve();

    expect(saveAugust).toHaveBeenCalledTimes(1);
    expect(saveSeptember).toHaveBeenCalledTimes(1);
    august.resolve();
    september.resolve();
    await Promise.all([augustRun, septemberRun]);
  });
});
