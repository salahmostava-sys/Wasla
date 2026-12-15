import {
  runInFlightOperation,
  type InFlightOperationResult,
} from '@shared/lib/inFlightOperations';

export type SalarySlipOperation = 'prepare' | 'send' | 'resend';

export function salarySlipOperationKey(
  operation: SalarySlipOperation,
  monthYear: string,
  employeeIds: readonly string[] | undefined,
): string {
  const scope = employeeIds === undefined
    ? 'all'
    : [...employeeIds].sort((a, b) => a.localeCompare(b)).join(',');
  return `salarySlip:${operation}:${monthYear}:${scope}`;
}

export function runSalarySlipOperation<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<InFlightOperationResult<T>> {
  return runInFlightOperation(key, operation);
}
