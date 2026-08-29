import { describe, expect, it, vi } from 'vitest';
import {
  runSalarySlipOperation,
  salarySlipOperationKey,
} from './salarySlipOperationGuard';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

describe('salary slip external-operation guard', () => {
  it('executes a double-invoked send only once for the same payroll scope', async () => {
    const pending = deferred();
    const send = vi.fn(() => pending.promise);
    const key = salarySlipOperationKey('send', '2026-08', ['employee-b', 'employee-a']);

    const first = runSalarySlipOperation(key, send);
    const duplicate = runSalarySlipOperation(key, send);
    await Promise.resolve();

    expect(send).toHaveBeenCalledTimes(1);
    expect(await duplicate).toEqual({ started: false });
    pending.resolve();
    await first;
  });

  it('uses a stable order-independent scope key', () => {
    expect(salarySlipOperationKey('prepare', '2026-08', ['b', 'a']))
      .toBe(salarySlipOperationKey('prepare', '2026-08', ['a', 'b']));
  });

  it('releases resend after an error and isolates different employees', async () => {
    const employeeA = deferred();
    const employeeB = deferred();
    const resendA = vi.fn(() => employeeA.promise);
    const resendB = vi.fn(() => employeeB.promise);
    const keyA = salarySlipOperationKey('resend', '2026-08', ['employee-a']);
    const keyB = salarySlipOperationKey('resend', '2026-08', ['employee-b']);

    const runA = runSalarySlipOperation(keyA, resendA);
    const runB = runSalarySlipOperation(keyB, resendB);
    await Promise.resolve();
    expect(resendA).toHaveBeenCalledTimes(1);
    expect(resendB).toHaveBeenCalledTimes(1);
    employeeA.reject(new Error('telegram failed'));
    employeeB.resolve();
    await expect(runA).rejects.toThrow('telegram failed');
    await runB;

    await expect(runSalarySlipOperation(keyA, async () => undefined))
      .resolves.toMatchObject({ started: true });
  });
});
