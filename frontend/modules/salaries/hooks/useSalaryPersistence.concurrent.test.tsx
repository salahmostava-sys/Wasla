import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { SalaryApprovalRecord } from '@services/salaryService';
import { useSalaryPersistence } from './useSalaryPersistence';

const serviceMocks = vi.hoisted(() => ({
  calculateSalaryForEmployeeMonth: vi.fn(),
  calculateSalaryForMonth: vi.fn(),
  approveSalaryRecords: vi.fn(),
  getApprovalSourceRecords: vi.fn(),
  unapproveSalaryRecord: vi.fn(),
  captureMonthSnapshot: vi.fn(),
  markSalaryPaid: vi.fn(),
  updateEmployee: vi.fn(),
  deleteDraft: vi.fn(),
}));

vi.mock('@services/salaryDataService', () => ({
  salaryDataService: {
    calculateSalaryForEmployeeMonth: serviceMocks.calculateSalaryForEmployeeMonth,
    calculateSalaryForMonth: serviceMocks.calculateSalaryForMonth,
    approveSalaryRecords: serviceMocks.approveSalaryRecords,
    getApprovalSourceRecords: serviceMocks.getApprovalSourceRecords,
    unapproveSalaryRecord: serviceMocks.unapproveSalaryRecord,
    captureMonthSnapshot: serviceMocks.captureMonthSnapshot,
    markSalaryPaid: serviceMocks.markSalaryPaid,
  },
}));

vi.mock('@services/employeeService', () => ({
  employeeService: { updateEmployee: serviceMocks.updateEmployee },
}));

vi.mock('@services/salaryDraftService', () => ({
  salaryDraftService: { deleteDraft: serviceMocks.deleteDraft },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const buildRow = (suffix: string, overrides: Partial<SalaryRow> = {}): SalaryRow => ({
  id: `salary-${suffix}`,
  dbId: null,
  dbVersion: null,
  employeeId: suffix === 'a'
    ? '11111111-1111-4111-8111-111111111111'
    : '22222222-2222-4222-8222-222222222222',
  employeeName: `Employee ${suffix.toUpperCase()}`,
  jobTitle: 'Driver',
  nationalId: `100000000${suffix === 'a' ? '1' : '2'}`,
  city: 'Makkah',
  cityKey: 'makkah',
  bankAccount: 'SA123',
  hasIban: true,
  paymentMethod: 'bank',
  registeredApps: [],
  platformOrders: {},
  platformSalaries: {},
  platformMetrics: {},
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customAdditions: {},
  customDeductions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'pending',
  preferredLanguage: 'ar',
  workDays: 30,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  engineBaseSalary: 2_000,
  ...overrides,
});

const buildRows = (count: number): SalaryRow[] => Array.from({ length: count }, (_, index) =>
  buildRow(String(index), {
    id: `salary-${index}`,
    employeeId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    employeeName: `Employee ${index}`,
  }),
);

const toast = {
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
};

function renderPersistence(initialRows: SalaryRow[]) {
  const queryClient = { invalidateQueries: vi.fn().mockResolvedValue(undefined) };
  return renderHook(() => {
    const [rows, setRows] = useState(initialRows);
    const persistence = useSalaryPersistence({
      rows,
      setRows,
      filtered: rows,
      selectedMonth: '2026-08',
      toast: toast as never,
      uid: 'user-1',
      queryClient: queryClient as never,
      payslipRow: null,
      setPayslipRow: vi.fn(),
      setEmployeeFieldSaving: vi.fn(),
    });
    return { rows, queryClient, ...persistence };
  });
}

const approvedRecords = (records: SalaryApprovalRecord[]) => records.map((record, index) => ({
  employee_id: record.employee_id,
  id: `db-${record.employee_id}-${index}`,
  version: 1,
}));

describe('useSalaryPersistence concurrency protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceMocks.approveSalaryRecords.mockReset();
    serviceMocks.approveSalaryRecords.mockImplementation(approvedRecords);
    serviceMocks.calculateSalaryForEmployeeMonth.mockResolvedValue({
      advance_deduction: 0,
      external_deduction: 0,
    });
    serviceMocks.calculateSalaryForMonth.mockResolvedValue([]);
    serviceMocks.captureMonthSnapshot.mockResolvedValue(undefined);
    serviceMocks.deleteDraft.mockResolvedValue(undefined);
    serviceMocks.markSalaryPaid.mockResolvedValue({
      salary_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      employee_id: '11111111-1111-4111-8111-111111111111',
      month_year: '2026-08',
      payment_state: 'paid',
      paid_at: '2026-08-31T12:00:00.000Z',
      paid_by: 'user-1',
      already_paid: false,
      settled_installment_ids: [],
    });
  });

  it('sends one approval request when Approve is invoked twice while pending', async () => {
    const approval = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    serviceMocks.approveSalaryRecords.mockReturnValue(approval.promise);
    const row = buildRow('a');
    const { result } = renderPersistence([row]);

    let first!: Promise<void>;
    let duplicate!: Promise<void>;
    act(() => {
      first = result.current.approveRow(row.id);
      duplicate = result.current.approveRow(row.id);
    });

    await act(async () => { await Promise.resolve(); });
    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(1);

    approval.resolve([{ employee_id: row.employeeId, id: 'db-a', version: 1 }]);
    await act(async () => { await Promise.all([first, duplicate]); });
  });

  it('runs one bulk approval while the same payroll period is pending', async () => {
    const calculation = deferred<unknown[]>();
    serviceMocks.calculateSalaryForMonth.mockReturnValue(calculation.promise);
    const row = buildRow('a');
    const { result } = renderPersistence([row]);

    let first!: Promise<void>;
    let duplicate!: Promise<void>;
    act(() => {
      first = result.current.approveAll();
      duplicate = result.current.approveAll();
    });

    await act(async () => { await Promise.resolve(); });
    expect(serviceMocks.calculateSalaryForMonth).toHaveBeenCalledTimes(1);
    expect(result.current.approveAllPending).toBe(true);

    calculation.resolve([]);
    await act(async () => { await Promise.all([first, duplicate]); });
    expect(result.current.approveAllPending).toBe(false);
  });

  it('sends one atomic payment command when Mark Paid is invoked twice while pending', async () => {
    const settlement = deferred<{
      salary_id: string;
      employee_id: string;
      month_year: string;
      payment_state: 'paid';
      paid_at: string;
      paid_by: string;
      already_paid: boolean;
      settled_installment_ids: string[];
    }>();
    serviceMocks.markSalaryPaid.mockReturnValue(settlement.promise);
    const row = buildRow('a', {
      status: 'approved',
      dbId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      dbVersion: 1,
      advanceInstallmentIds: ['installment-a'],
    });
    const { result } = renderPersistence([row]);

    let first!: Promise<void>;
    let duplicate!: Promise<void>;
    act(() => {
      first = result.current.markAsPaid(row);
      duplicate = result.current.markAsPaid(row);
    });

    await act(async () => { await Promise.resolve(); });
    expect(serviceMocks.markSalaryPaid).toHaveBeenCalledTimes(1);
    expect(result.current.pendingRowOperations[row.id]).toBe('paying');

    settlement.resolve({
      salary_id: row.dbId!,
      employee_id: row.employeeId,
      month_year: '2026-08',
      payment_state: 'paid',
      paid_at: '2026-08-31T12:00:00.000Z',
      paid_by: 'user-1',
      already_paid: false,
      settled_installment_ids: ['installment-a'],
    });
    await act(async () => { await Promise.all([first, duplicate]); });
    expect(result.current.pendingRowOperations[row.id]).toBeUndefined();
  });

  it('releases the payment lock after an RPC failure so a later retry can run', async () => {
    const row = buildRow('a', {
      status: 'approved',
      dbId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    serviceMocks.markSalaryPaid
      .mockRejectedValueOnce(new Error('payment failed'))
      .mockResolvedValueOnce({
        salary_id: row.dbId!,
        employee_id: row.employeeId,
        month_year: '2026-08',
        payment_state: 'paid',
        paid_at: '2026-08-31T12:00:00.000Z',
        paid_by: 'user-1',
        already_paid: false,
        settled_installment_ids: [],
      });
    const { result } = renderPersistence([row]);

    let firstAttempt!: Promise<void>;
    act(() => { firstAttempt = result.current.markAsPaid(row); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await firstAttempt; });
    expect(result.current.pendingRowOperations[row.id]).toBeUndefined();

    let retryAttempt!: Promise<void>;
    act(() => { retryAttempt = result.current.markAsPaid(row); });
    await act(async () => { await retryAttempt; });
    expect(serviceMocks.markSalaryPaid).toHaveBeenCalledTimes(2);
    expect(result.current.rows[0].status).toBe('paid');
  });

  it('syncs an already-paid response without attempting installment mutations', async () => {
    const row = buildRow('a', {
      status: 'approved',
      dbId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    serviceMocks.markSalaryPaid.mockResolvedValueOnce({
      salary_id: row.dbId!,
      employee_id: row.employeeId,
      month_year: '2026-08',
      payment_state: 'paid',
      paid_at: '2026-08-31T12:00:00.000Z',
      paid_by: 'user-1',
      already_paid: true,
      settled_installment_ids: [],
    });
    const { result } = renderPersistence([row]);

    let attempt!: Promise<void>;
    act(() => { attempt = result.current.markAsPaid(row); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await attempt; });

    expect(result.current.rows[0].status).toBe('paid');
    expect(toast.success).toHaveBeenCalledWith('الراتب مصروف مسبقًا وتمت مزامنة حالته');
  });

  it('allows approvals for two different salary rows to run concurrently', async () => {
    const approvalA = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    const approvalB = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    const rowA = buildRow('a');
    const rowB = buildRow('b');
    serviceMocks.approveSalaryRecords.mockImplementation((records) => (
      records[0].employee_id === rowA.employeeId ? approvalA.promise : approvalB.promise
    ));
    const { result } = renderPersistence([rowA, rowB]);

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.approveRow(rowA.id);
      second = result.current.approveRow(rowB.id);
    });

    await act(async () => { await Promise.resolve(); });
    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(2);

    approvalA.resolve([{ employee_id: rowA.employeeId, id: 'db-a', version: 1 }]);
    approvalB.resolve([{ employee_id: rowB.employeeId, id: 'db-b', version: 1 }]);
    await act(async () => { await Promise.all([first, second]); });
  });

  it('keeps the bulk lock for the entire multi-batch operation', async () => {
    const firstBatch = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    serviceMocks.approveSalaryRecords
      .mockReturnValueOnce(firstBatch.promise)
      .mockImplementation(approvedRecords);
    const { result } = renderPersistence(buildRows(501));

    let first!: Promise<void>;
    let duplicate!: Promise<void>;
    act(() => {
      first = result.current.approveAll();
      duplicate = result.current.approveAll();
    });

    await act(async () => { await Promise.resolve(); });
    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(1);
    expect(result.current.approveAllPending).toBe(true);

    firstBatch.resolve(approvedRecords(serviceMocks.approveSalaryRecords.mock.calls[0][0]));
    await act(async () => { await Promise.all([first, duplicate]); });
    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(2);
    expect(result.current.approveAllPending).toBe(false);
  });

  it('stops on a later batch failure, refetches, and leaves only the successful batch approved', async () => {
    const firstBatch = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    serviceMocks.approveSalaryRecords
      .mockReturnValueOnce(firstBatch.promise)
      .mockRejectedValueOnce(new Error('second batch failed'))
      .mockImplementation(approvedRecords);
    const { result } = renderPersistence(buildRows(501));

    let operation!: Promise<void>;
    act(() => { operation = result.current.approveAll(); });
    await act(async () => { await Promise.resolve(); });
    firstBatch.resolve(approvedRecords(serviceMocks.approveSalaryRecords.mock.calls[0][0]));
    await act(async () => { await operation; });

    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(2);
    expect(serviceMocks.approveSalaryRecords.mock.calls.map(([batch]) => batch.length)).toEqual([500, 1]);
    expect(result.current.queryClient.invalidateQueries).toHaveBeenCalledTimes(2);
    expect(result.current.rows.slice(0, 500).every((row) => row.status === 'approved')).toBe(true);
    expect(result.current.rows.slice(500).every((row) => row.status === 'pending')).toBe(true);
    expect(toast.error).toHaveBeenCalled();
    expect(result.current.approveAllPending).toBe(false);
  });

  it('does not start later batches after a first-batch failure and permits a fresh retry', async () => {
    const firstFailure = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    serviceMocks.approveSalaryRecords
      .mockReturnValueOnce(firstFailure.promise);
    const { result } = renderPersistence(buildRows(501));

    let firstOperation!: Promise<void>;
    act(() => { firstOperation = result.current.approveAll(); });
    await act(async () => { await Promise.resolve(); });
    firstFailure.reject(new Error('first batch failed'));
    await act(async () => { await firstOperation; });
    expect(serviceMocks.approveSalaryRecords).toHaveBeenCalledTimes(1);
    expect(result.current.queryClient.invalidateQueries).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalled();

    const retryFirstBatch = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    const retryLastBatch = deferred<Array<{ employee_id: string; id: string; version: number }>>();
    serviceMocks.approveSalaryRecords
      .mockReturnValueOnce(retryFirstBatch.promise)
      .mockReturnValueOnce(retryLastBatch.promise);
    let retryOperation!: Promise<void>;
    act(() => { retryOperation = result.current.approveAll(); });
    await act(async () => { await Promise.resolve(); });
    retryFirstBatch.resolve(approvedRecords(serviceMocks.approveSalaryRecords.mock.calls[1][0]));
    await act(async () => { await Promise.resolve(); });
    retryLastBatch.resolve(approvedRecords(serviceMocks.approveSalaryRecords.mock.calls[2][0]));
    await act(async () => { await retryOperation; });
    expect(serviceMocks.approveSalaryRecords.mock.calls.slice(1).map(([batch]) => batch.length)).toEqual([500, 1]);
    expect(result.current.approveAllPending).toBe(false);
  });

});
