import { beforeEach, describe, expect, it, vi } from 'vitest';

const { result, fromMock } = vi.hoisted(() => {
  const resultLocal: { value: { data: unknown; error: unknown } } = { value: { data: [], error: null } };
  return {
    result: resultLocal,
    fromMock: vi.fn(() => {
      const proxy: unknown = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'then') return (resolve: (value: unknown) => unknown) => resolve(resultLocal.value);
            return () => proxy;
          },
        },
      );
      return proxy;
    }),
  };
});

vi.mock('@services/supabase/client', () => ({ supabase: { from: fromMock, rpc: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@services/serverFunction', () => ({ callServerFunction: vi.fn() }));

import { advanceService } from './advanceService';
import { salaryService } from './salaryService';

const failing = { data: null, error: { message: 'read failed' } };

describe('paged reads surface a failed page instead of returning partial data', () => {
  beforeEach(() => {
    result.value = { data: [], error: null };
    fromMock.mockClear();
  });

  it.each([
    ['salaryService.getByMonth', () => salaryService.getByMonth('2026-05')],
    ['salaryService.getEmployees', () => salaryService.getEmployees()],
    ['advanceService.getMonthInstallmentsForAdvances', () => advanceService.getMonthInstallmentsForAdvances('2026-05', ['a1'])],
    ['advanceService.getPendingInstallmentsForAdvances', () => advanceService.getPendingInstallmentsForAdvances(['a1'])],
    ['advanceService.getActiveAndPausedForSalaryContext', () => advanceService.getActiveAndPausedForSalaryContext()],
    ['advanceService.getEmployees', () => advanceService.getEmployees()],
    ['advanceService.getEmployeesForViolationImport', () => advanceService.getEmployeesForViolationImport()],
  ])('%s rejects on a failed page', async (_name, run) => {
    result.value = failing;

    await expect(run()).rejects.toThrow();
  });

  it.each([
    ['salaryService.getByMonth', () => salaryService.getByMonth('2026-05')],
    ['salaryService.getEmployees', () => salaryService.getEmployees()],
    ['advanceService.getActiveAndPausedForSalaryContext', () => advanceService.getActiveAndPausedForSalaryContext()],
    ['advanceService.getEmployeesForViolationImport', () => advanceService.getEmployeesForViolationImport()],
  ])('%s returns an empty list when the table is empty', async (_name, run) => {
    await expect(run()).resolves.toEqual([]);
  });
});
