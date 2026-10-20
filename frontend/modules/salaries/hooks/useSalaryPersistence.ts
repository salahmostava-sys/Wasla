import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isEmployeeIdUuid, isValidSalaryMonthYear } from '@shared/lib/salaryValidation';
import { salaryDataService } from '@services/salaryDataService';
import { employeeService } from '@services/employeeService';
import { salaryDraftService } from '@services/salaryDraftService';
import { ServiceError } from '@services/serviceError';
import {
  buildSalaryRowSnapshot,
  buildSalaryApprovalRecord,
  calculateCanonicalPayrollTotals,
  getManualDeductionTotal,
  getSalaryApprovalBlockReason,
} from '@modules/salaries/lib/salaryDomain';

import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type {
  SalaryApprovalRecord,
  SalaryApprovalResult,
  SalaryApprovalSourceRecord,
} from '@services/salaryService';
import { getDisplayedBaseSalary } from '@modules/salaries/lib/salaryUtils';
import { useSafeAction } from '@shared/hooks/useSafeAction';
import { logError } from '@shared/lib/logger';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import { approveSalaryRecordsInBatches } from '@services/salaryApprovalBatches';
import { isSalaryPaymentMethodAllowed } from '@modules/salaries/lib/salaryPaymentEligibility';
import {
  hasInFlightOperation,
  hasInFlightOperationWithPrefix,
  runInFlightOperation,
} from '@shared/lib/inFlightOperations';

import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { useTl, tl as tlNow } from '@app/i18n/literals';

export type SalaryRowOperation = 'approving' | 'unapproving' | 'paying';

const SALARY_ROW_OPERATION_PREFIX = 'salaryMutation:';
const salaryRowOperationKey = (rowId: string) => `${SALARY_ROW_OPERATION_PREFIX}${rowId}`;
const approveAllOperationKey = (monthYear: string) => `approveAll:${monthYear}`;

/** PT409 is the PostgREST HTTP conflict raised by approve_salary_records.
 * 40001 remains accepted while clients and migrations roll out independently. */
export function isVersionConflictError(err: unknown): boolean {
  const cause = err instanceof ServiceError ? err.cause : err;
  if (!cause || typeof cause !== 'object') return false;
  const code = (cause as { code?: unknown }).code;
  return code === 'PT409' || code === '40001';
}

/**
 * Runs an approval attempt; if it fails on a stale optimistic-lock version
 * (the underlying numbers legitimately changed since the client's snapshot —
 * e.g. after a recalculation), refetches the current version/identity and
 * retries exactly once with corrected data. Any other failure, or a second
 * conflict, propagates to the caller's normal error handling.
 */
export async function approveWithVersionConflictRetry(
  attempt: () => Promise<SalaryApprovalResult[]>,
  retryWithFreshVersion: () => Promise<SalaryApprovalResult[]>,
): Promise<SalaryApprovalResult[]> {
  try {
    return await attempt();
  } catch (err) {
    if (!isVersionConflictError(err)) throw err;
    return retryWithFreshVersion();
  }
}

export async function retryApprovalWithFreshRecords(
  recalculate: () => Promise<unknown>,
  reloadRecords: () => Promise<SalaryApprovalSourceRecord[]>,
  approvalRecordFor: (record: SalaryApprovalSourceRecord) => SalaryApprovalRecord,
  approve: (records: SalaryApprovalRecord[]) => Promise<SalaryApprovalResult[]>,
): Promise<SalaryApprovalResult[]> {
  await recalculate();
  const freshRecords = await reloadRecords();
  return approve(freshRecords.map(approvalRecordFor));
}

const snapshotHasInstallmentIdentity = (snapshot: unknown): boolean =>
  !!snapshot &&
  typeof snapshot === 'object' &&
  !Array.isArray(snapshot) &&
  Array.isArray((snapshot as { advanceInstallmentIds?: unknown }).advanceInstallmentIds);

export function approvalRecordFromSource(
  source: SalaryApprovalSourceRecord,
  fallbackSnapshot: unknown,
): SalaryApprovalRecord {
  const { version, sheet_snapshot: savedSnapshot, ...approvalValues } = source;
  return {
    ...approvalValues,
    // B6 payment settlement trusts only the approved snapshot's exact
    // installment identity. A legacy or partial source snapshot must not
    // replace the current approval fallback and silently lose that identity.
    sheet_snapshot: snapshotHasInstallmentIdentity(savedSnapshot)
      ? savedSnapshot
      : fallbackSnapshot,
    expected_version: version,
  };
}


export interface UseSalaryPersistenceParams {
  rows: SalaryRow[];
  setRows: React.Dispatch<React.SetStateAction<SalaryRow[]>>;
  filtered: SalaryRow[];
  selectedMonth: string;
  toast: typeof sonnerToast;
  uid: string;
  queryClient: ReturnType<typeof import('@tanstack/react-query').useQueryClient>;
  payslipRow: SalaryRow | null;
  setPayslipRow: React.Dispatch<React.SetStateAction<SalaryRow | null>>;
  setEmployeeFieldSaving: React.Dispatch<React.SetStateAction<string | null>>;
}


export function useSalaryPersistence(params: UseSalaryPersistenceParams) {
  const tl = useTl();
  const {
    rows: _rows,
    setRows,
    filtered,
    selectedMonth,
    toast,
    uid,
    queryClient,
    payslipRow,
    setPayslipRow,
    setEmployeeFieldSaving,
  } = params;

  const { run } = useSafeAction({ toast, errorTitle: tl('حدث خطأ') });
  const { t } = useTranslation();

  const [pendingRowOperations, setPendingRowOperations] = useState<Record<string, SalaryRowOperation>>({});
  const [approveAllPending, setApproveAllPending] = useState(false);

  const runSalaryRowOperation = useCallback(async (
    rowId: string,
    operationName: SalaryRowOperation,
    operation: () => Promise<void>,
  ): Promise<void> => {
    if (hasInFlightOperation(approveAllOperationKey(selectedMonth))) return;

    await runInFlightOperation(salaryRowOperationKey(rowId), async () => {
      setPendingRowOperations((current) => ({ ...current, [rowId]: operationName }));
      try {
        await operation();
      } finally {
        setPendingRowOperations((current) => {
          if (current[rowId] !== operationName) return current;
          const next = { ...current };
          delete next[rowId];
          return next;
        });
      }
    });
  }, [selectedMonth]);

  const getLatestRows = useCallback((): Promise<SalaryRow[]> => {
    return new Promise((resolve) => {
      setRows((prev) => {
        resolve(prev);
        return prev;
      });
    });
  }, [setRows]);

  const getLatestRow = useCallback((id: string): Promise<SalaryRow | undefined> => {
    return getLatestRows().then(rows => rows.find(r => r.id === id));
  }, [getLatestRows]);

  const refreshMonthSnapshot = useCallback(() => {
    salaryDataService.captureMonthSnapshot(selectedMonth).catch((error) => {
      logError('[Salaries] Failed to refresh salary month snapshot', error, { level: 'warn' });
    });
  }, [selectedMonth]);

  const refetchPayrollState = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: salaryQueryKeys.context(uid, selectedMonth),
    });
    await queryClient.invalidateQueries({
      queryKey: salaryQueryKeys.preview(uid, selectedMonth),
    });
  }, [queryClient, uid, selectedMonth]);

  const updateRow = useCallback(
    (id: string, patch: Partial<SalaryRow>) => {
      const patchChangesRow = (row: SalaryRow) =>
        Object.entries(patch).some(([key, value]) => {
          const currentValue = (row as unknown as Record<string, unknown>)[key];
          if (currentValue === value) return false;
          if (
            currentValue &&
            value &&
            typeof currentValue === 'object' &&
            typeof value === 'object'
          ) {
            return JSON.stringify(currentValue) !== JSON.stringify(value);
          }
          return true;
        });

      setRows((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const updated = { ...r, ...patch };
          if (patchChangesRow(r) && !('status' in patch) && !('isDirty' in patch)) {
            updated.isDirty = true;
          }
          return updated;
        }),
      );
      if (payslipRow?.id === id) setPayslipRow((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    [payslipRow, setRows, setPayslipRow],
  );


  // computeServerSalaryForPayment computes manualDeduction ONCE here and returns
  // it in the result; callers must NOT call getManualDeductionTotal separately
  // (P1: avoid redundant computation on each approve/pay call).
  const computeServerSalaryForPayment = useCallback(
    async (row: SalaryRow, monthYear: string) => {
      const manualDeduction = getManualDeductionTotal(row);
      const calcData = await salaryDataService.calculateSalaryForEmployeeMonth(
        row.employeeId,
        monthYear,
        row.paymentMethod,
        manualDeduction,
        null,
      );
      const calc = (Array.isArray(calcData) ? calcData[0] : calcData) as
        | Record<string, number>
        | undefined;
      const advanceDeduction = Number(calc?.advance_deduction ?? row.advanceDeduction ?? 0);
      const externalDeduction = Number(calc?.external_deduction ?? row.externalDeduction ?? 0);
      const totals = calculateCanonicalPayrollTotals({
        ...row,
        advanceDeduction,
        externalDeduction,
      });
      return {
        manualDeduction,
        baseSalary: totals.grossSalary,
        advanceDeduction,
        externalDeduction,
        totalAdditions: totals.totalAdditions,
        netSalary: totals.netSalary,
      };
    },
    [],
  );

  const approveRow = useCallback(
    async (id: string) => {
      await runSalaryRowOperation(id, 'approving', async () => {
        const row = await getLatestRow(id);
        if (!row) return;
        const approvalBlockReason = getSalaryApprovalBlockReason(row);
        if (approvalBlockReason) {
          toast.error(tlNow('تعذّر اعتماد الراتب'), {
            description: approvalBlockReason,
          });
          return;
        }
        if (!isEmployeeIdUuid(row.employeeId) || !isValidSalaryMonthYear(selectedMonth)) {
          toast.error(tlNow('تعذّر الاعتماد'), {
            description: tlNow('معرف الموظف أو الشهر غير صالح'),
          });
          return;
        }

        const calcResult = await run(
          () => computeServerSalaryForPayment(row, selectedMonth),
          { errorTitle: tlNow('تعذّر حساب الراتب من الخادم') },
        );
        if (!calcResult) return;

        const { advanceDeduction, externalDeduction } = calcResult;
        const rowSnapshot = buildSalaryRowSnapshot({
          ...row,
          advanceDeduction,
          externalDeduction,
        });

        const buildApprovalRecord = (expectedVersion: number | null): SalaryApprovalRecord =>
          buildSalaryApprovalRecord({
            row,
            monthYear: selectedMonth,
            advanceDeduction,
            externalDeduction,
            expectedVersion,
          });

        const approvedRecords = await run(
          () =>
            approveWithVersionConflictRetry(
              () => salaryDataService.approveSalaryRecords([
                buildApprovalRecord(row.dbId ? row.dbVersion : null),
              ]),
              () => retryApprovalWithFreshRecords(
                () => computeServerSalaryForPayment(row, selectedMonth),
                () => salaryDataService.getApprovalSourceRecords([row.employeeId], selectedMonth),
                (current) => approvalRecordFromSource(current, rowSnapshot),
                (records) => salaryDataService.approveSalaryRecords(records),
              ),
            ),
          { errorTitle: tlNow('تعذّر حفظ الاعتماد') },
        );
        const approvedRecord = approvedRecords?.[0];
        if (!approvedRecord) return;

        refreshMonthSnapshot();

        salaryDraftService.deleteDraft(selectedMonth, row.employeeId).catch((e) => {
          logError('[Salaries] Failed to clear draft after approve', e, { level: 'warn' });
        });

        updateRow(id, {
          status: 'approved',
          isDirty: false,
          advanceDeduction,
          externalDeduction,
          dbId: approvedRecord.id,
          dbVersion: approvedRecord.version,
        });
        toast.success(tlNow('تم اعتماد الراتب'));
      });
    },
    [selectedMonth, toast, run, computeServerSalaryForPayment, updateRow, refreshMonthSnapshot, getLatestRow, runSalaryRowOperation],
  );

  const unapproveRow = useCallback(
    async (id: string) => {
      await runSalaryRowOperation(id, 'unapproving', async () => {
        const row = await getLatestRow(id);
        if (!row) return;
        const expectedVersion = row.dbVersion;
        if (expectedVersion === null) {
          toast.error(tlNow('تعذّر إلغاء الاعتماد'), {
            description: tlNow('نسخة سجل الراتب غير متاحة؛ حدّث الصفحة ثم حاول مجددًا.'),
          });
          return;
        }

        const unapprovedRecord = await run(
          () => salaryDataService.unapproveSalaryRecord(
            row.employeeId,
            selectedMonth,
            expectedVersion,
          ),
          { errorTitle: tlNow('تعذّر إلغاء الاعتماد') },
        );
        if (!unapprovedRecord) return;

        refreshMonthSnapshot();

        updateRow(id, {
          status: 'pending',
          isDirty: true,
          dbId: unapprovedRecord.id,
          dbVersion: unapprovedRecord.version,
        });
        toast.success(tlNow('تم إلغاء الاعتماد'));
      });
    },
    [toast, run, updateRow, refreshMonthSnapshot, getLatestRow, selectedMonth, runSalaryRowOperation],
  );


  const markAsPaid = useCallback(
    async (row: SalaryRow) => {
      await runSalaryRowOperation(row.id, 'paying', async () => {
        const paymentErrorTitle = tlNow('تعذّر صرف الراتب');
        const approvalBlockReason = getSalaryApprovalBlockReason(row);
        if (approvalBlockReason) {
          toast.error(paymentErrorTitle, {
            description: approvalBlockReason,
          });
          return;
        }
        if (row.status !== 'approved' || row.isDirty || !row.dbId) {
          toast.error(paymentErrorTitle, {
            description: tlNow('يجب أن يكون الراتب معتمدًا وغير معدّل قبل الصرف. حدّث الصفحة ثم حاول مجددًا.'),
          });
          return;
        }
        const payment = await run(
          () => salaryDataService.markSalaryPaid(row.dbId!),
          { errorTitle: paymentErrorTitle },
        );
        if (!payment) return;

        salaryDraftService.deleteDraft(selectedMonth, row.employeeId).catch((e) => {
          logError('[Salaries] Failed to clear draft after payment', e, { level: 'warn' });
        });

        await refetchPayrollState().catch((error) => {
          logError('[Salaries] Failed to refetch payroll after payment', error, { level: 'warn' });
        });
        updateRow(row.id, {
          status: 'paid',
          isDirty: false,
        });
        toast.success(
          payment.already_paid ? tlNow('الراتب مصروف مسبقًا وتمت مزامنة حالته') : tlNow('تم الصرف وحفظ سجل الراتب'),
        );
      });
    },
    [
      selectedMonth,
      toast,
      run,
      refetchPayrollState,
      updateRow,
      runSalaryRowOperation,],
  );


  const approveAllUnlocked = useCallback(async () => {
    // FIX #1: read fresh rows from state to prevent stale closure data.
    // We read fresh rows, then re-filter using filtered ids.
    const filteredIds = new Set(filtered.map((r) => r.id));
    const freshRows = await getLatestRows();
    const candidateRows = freshRows
      .filter((r) => filteredIds.has(r.id))
      .filter((r) => r.status === 'pending' || r.isDirty);
    const blockedRows = candidateRows.filter((row) => getSalaryApprovalBlockReason(row));
    const approvalRows = candidateRows.filter((row) => !getSalaryApprovalBlockReason(row));
    if (blockedRows.length > 0) {
      toast.error(tlNow('تم منع اعتماد {{blockedRowsCount}} راتب لعدم اكتمال بيانات الحساب', { blockedRowsCount: blockedRows.length }), {
        description: blockedRows.map((row) => row.employeeName).join('، '),
      });
    }
    if (approvalRows.length === 0) return;
    if (!isValidSalaryMonthYear(selectedMonth)) {
      toast.error(tlNow('خطأ'), { description: tlNow('الشهر المحدد غير صالح') });
      return;
    }

    const monthCalcData = await run(
      () => salaryDataService.calculateSalaryForMonth(selectedMonth),
      { errorTitle: tlNow('خطأ أثناء الحساب من الخادم') },
    );
    // FIX M7: undefined means run() caught an error and showed a toast; abort.
    if (monthCalcData === undefined) return;

    // monthCalcData may be empty array if the RPC returned no rows (legitimate).
    // We handle rows with no server calc gracefully below via skippedRows.
    const monthCalcMap = new Map<string, Record<string, number>>(
      (Array.isArray(monthCalcData) ? monthCalcData : []).map((item) => [
        String((item as Record<string, unknown>).employee_id),
        item as Record<string, number>,
      ]),
    );

    const skippedRows: string[] = [];
    const payableRows = approvalRows.filter((row) => {
      const calc = monthCalcMap.get(row.employeeId);
      if (!calc && getDisplayedBaseSalary(row) <= 0) {
        skippedRows.push(row.employeeName);
        return false;
      }
      return true;
    });

    const buildApprovalRecord = (row: SalaryRow, expectedVersion: number | null): SalaryApprovalRecord => {
      const calc = monthCalcMap.get(row.employeeId);
      return buildSalaryApprovalRecord({
        row,
        monthYear: selectedMonth,
        advanceDeduction: Number(calc?.advance_deduction ?? row.advanceDeduction ?? 0),
        externalDeduction: Number(calc?.external_deduction ?? row.externalDeduction ?? 0),
        expectedVersion,
      });
    };

    const records = payableRows.map((row) => buildApprovalRecord(row, row.dbId ? row.dbVersion : null));
    const recordByEmployeeId = new Map(records.map((record) => [record.employee_id, record]));

    const rowByEmployeeId = new Map(payableRows.map((row) => [row.employeeId, row]));
    const approveBatch = (batch: SalaryApprovalRecord[]) =>
      approveWithVersionConflictRetry(
        () => salaryDataService.approveSalaryRecords(batch),
        () => retryApprovalWithFreshRecords(
          () => salaryDataService.calculateSalaryForMonth(selectedMonth),
          () => salaryDataService.getApprovalSourceRecords(
            batch.map((record) => record.employee_id),
            selectedMonth,
          ),
          (current) => {
            const row = rowByEmployeeId.get(current.employee_id);
            return approvalRecordFromSource(
              current,
              row ? buildSalaryRowSnapshot(row) : {},
            );
          },
          (freshRecords) => salaryDataService.approveSalaryRecords(freshRecords),
        ),
      );

    const batchResult = records.length === 0
      ? {
          approvedRecords: [],
          completed: 0,
          total: 0,
          totalBatches: 0,
          failedBatchIndex: null,
          failedBatchSize: 0,
          error: null,
        }
      : await approveSalaryRecordsInBatches(
          records,
          approveBatch,
        );

    const approvedRecords = batchResult.approvedRecords;
    const approvedByEmployeeId = new Map(
      approvedRecords.map((record) => [record.employee_id, record]),
    );
    await Promise.all(
      approvalRows
        .filter((r) => approvedByEmployeeId.has(r.employeeId))
        .map((r) =>
          salaryDraftService.deleteDraft(selectedMonth, r.employeeId).catch((e) => {
            logError('[Salaries] Failed to clear draft after bulk approve', e, { level: 'warn' });
          }),
        ),
    );
    setRows((prev) =>
      prev.map((r) => {
        const approvedRecord = approvedByEmployeeId.get(r.employeeId);
        const payload = recordByEmployeeId.get(r.employeeId);
        if (!approvedRecord) return r;
        return {
          ...r,
          status: 'approved' as const,
          isDirty: false,
          advanceDeduction: payload?.advance_deduction ?? r.advanceDeduction,
          externalDeduction: payload?.external_deduction ?? r.externalDeduction,
          dbId: approvedRecord.id,
          dbVersion: approvedRecord.version,
        };
      }),
    );

    if (batchResult.error) {
      logError('[Salaries] Bulk salary approval batch failed', batchResult.error, {
        level: 'error',
        meta: {
          failedBatchIndex: batchResult.failedBatchIndex,
          failedBatchSize: batchResult.failedBatchSize,
          approvedCount: approvedRecords.length,
          total: records.length,
        },
      });
      await refetchPayrollState().catch((error) => {
        logError('[Salaries] Failed to refetch payroll after partial approval', error, { level: 'warn' });
      });
      if (approvedRecords.length > 0) {
        toast.error(t('salaryApprovalPartialFailure', {
          approved: approvedRecords.length,
          total: records.length,
          remaining: records.length - approvedRecords.length,
        }));
      } else {
        toast.error(t('salaryApprovalFailure'));
      }
      return;
    }

    if (approvedRecords.length === 0) return;

    refreshMonthSnapshot();
    if (skippedRows.length > 0) {
      toast.warning(tlNow('تم تخطي {{skippedRowsCount}} موظف (لا يوجد حساب من الخادم)', { skippedRowsCount: skippedRows.length }), {
        description: skippedRows.join('، '),
      });
    }
    if (approvedRecords.length > 0) {
      toast.success(tlNow('تم اعتماد {{approvedRecordsCount}} راتب وحفظها', { approvedRecordsCount: approvedRecords.length }));
    }
  }, [filtered, selectedMonth, toast, t, run, setRows, refreshMonthSnapshot, refetchPayrollState, getLatestRows]);

  const approveAll = useCallback(async () => {
    if (hasInFlightOperationWithPrefix(SALARY_ROW_OPERATION_PREFIX)) return;

    await runInFlightOperation(approveAllOperationKey(selectedMonth), async () => {
      setApproveAllPending(true);
      try {
        await approveAllUnlocked();
      } finally {
        setApproveAllPending(false);
      }
    });
  }, [approveAllUnlocked, selectedMonth]);


  const persistEmployeeCity = useCallback(
    async (row: SalaryRow, nextCity: 'makkah' | 'jeddah') => {
      if (row.cityKey === nextCity) return;
      setEmployeeFieldSaving(`${row.employeeId}:city`);
      await run(
        async () => {
          await employeeService.updateEmployee(row.employeeId, { city: nextCity });
          // FIX C4: correct query key; was 'base-context', now 'context' to match useSalaryData.
          await queryClient.invalidateQueries({
            queryKey: salaryQueryKeys.context(uid, selectedMonth),
          });
          toast.success(tlNow('تم تحديث الفرع'));
        },
        { errorTitle: tlNow('فشل تحديث الفرع') },
      );
      setEmployeeFieldSaving(null);
    },
    [toast, queryClient, uid, selectedMonth, setEmployeeFieldSaving, run],
  );

  const persistEmployeePaymentMethod = useCallback(
    (row: SalaryRow, next: 'bank' | 'cash') => {
      if (row.paymentMethod === next) return;
      if (
        hasInFlightOperation(salaryRowOperationKey(row.id))
        || hasInFlightOperation(approveAllOperationKey(selectedMonth))
      ) return;
      if (
        next === 'bank'
        && row.paymentEligibility
        && !isSalaryPaymentMethodAllowed(row.paymentEligibility, next)
      ) {
        toast.error(tlNow('التحويل البنكي غير متاح'), {
          description: tlNow('مرّ شهران تقويميان أو أكثر على انتهاء الإقامة؛ طريقة الصرف المتاحة هي الكاش.'),
        });
        return;
      }
      if (next === 'bank' && !row.hasIban) {
        toast.error(tlNow('لا يوجد رقم آيبان'), {
          description: tlNow('أضف رقم الآيبان من ملف الموظف قبل اختيار التحويل البنكي.'),
        });
        return;
      }
      setEmployeeFieldSaving(`${row.employeeId}:payment`);
      updateRow(row.id, { paymentMethod: next });
      toast.success(tlNow('تم تحديث طريقة الصرف; اعتمد الراتب لحفظ التغيير نهائيا'));
      setEmployeeFieldSaving(null);
    },
    [selectedMonth, toast, setEmployeeFieldSaving, updateRow],
  );

  return {
    updateRow,
    approveRow,
    unapproveRow,
    pendingRowOperations,
    approveAllPending,
    markAsPaid,
    approveAll,
    persistEmployeeCity,
    persistEmployeePaymentMethod,
    computeServerSalaryForPayment,
  };
}
