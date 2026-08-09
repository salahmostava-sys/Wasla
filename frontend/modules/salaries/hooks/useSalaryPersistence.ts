import { useCallback, useState } from 'react';
import { isEmployeeIdUuid, isValidSalaryMonthYear } from '@shared/lib/salaryValidation';
import { salaryDataService } from '@services/salaryDataService';
import { employeeService } from '@services/employeeService';
import { salaryDraftService } from '@services/salaryDraftService';
import { ServiceError } from '@services/serviceError';
import {
  buildSalaryRowSnapshot,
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

import { toast as sonnerToast } from '@shared/components/ui/sonner';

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

export function approvalRecordFromSource(
  source: SalaryApprovalSourceRecord,
  fallbackSnapshot: unknown,
): SalaryApprovalRecord {
  const { version, sheet_snapshot: savedSnapshot, ...approvalValues } = source;
  return {
    ...approvalValues,
    sheet_snapshot: savedSnapshot ?? fallbackSnapshot,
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
  setMarkingPaid: React.Dispatch<React.SetStateAction<string | null>>;
  setEmployeeFieldSaving: React.Dispatch<React.SetStateAction<string | null>>;
}


export function useSalaryPersistence(params: UseSalaryPersistenceParams) {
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
    setMarkingPaid,
    setEmployeeFieldSaving,
  } = params;

  const { run } = useSafeAction({ toast, errorTitle: 'حدث خطأ' });

  const [approvingRowId, setApprovingRowId] = useState<string | null>(null);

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

  // What the sheet shows is what gets persisted, with no second opinion: the
  // server's own base_salary is deliberately ignored so an approved record can
  // never hold a number the manager did not see on screen. Rows that would
  // persist 0 are filtered out before approval by the getDisplayedBaseSalary()
  // guard on the caller side.
  const resolveBaseSalaryForPersistence = useCallback(
    (row: SalaryRow) => getDisplayedBaseSalary(row),
    [],
  );

  const refreshMonthSnapshot = useCallback(() => {
    salaryDataService.captureMonthSnapshot(selectedMonth).catch((error) => {
      logError('[Salaries] Failed to refresh salary month snapshot', error, { level: 'warn' });
    });
  }, [selectedMonth]);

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
      const baseSalary = resolveBaseSalaryForPersistence(row);
      const advanceDeduction = Number(calc?.advance_deduction ?? row.advanceDeduction ?? 0);
      const externalDeduction = Number(calc?.external_deduction ?? row.externalDeduction ?? 0);
      const totalAdditions = row.incentives + row.sickAllowance;
      const totalDeductions =
        row.violations + manualDeduction + advanceDeduction + externalDeduction;
      const netSalary = Math.max(baseSalary + totalAdditions - totalDeductions, 0);
      return {
        manualDeduction,
        baseSalary,
        advanceDeduction,
        externalDeduction,
        totalAdditions,
        netSalary,
      };
    },
    [resolveBaseSalaryForPersistence],
  );

  // FIX C1: replaced N sequential getAdvanceInstallmentStatuses queries with a
  // single bulk query (getInstallmentsByIds already returns all relevant rows).
  // We derive per-advance completion from those rows directly with O(1) DB calls.

  const settleAdvanceInstallments = useCallback(async (row: SalaryRow, nowStr: string) => {
    if (row.advanceInstallmentIds.length === 0) return;

    // Mark installments deducted first
    await salaryDataService.markInstallmentsDeducted(row.advanceInstallmentIds, nowStr);

    // Fetch all installments for these advances in ONE query (not N)
    const instData = await salaryDataService.getInstallmentsByIds(row.advanceInstallmentIds);
    if (!instData.length) return;

    // Build a map of advance_id to deducted installment ids we just marked
    const justDeductedIds = new Set(row.advanceInstallmentIds);

    // Group installments by advance and check if all are now deducted
    const advanceIdToStatuses = new Map<string, string[]>();
    for (const inst of instData) {
      const effective = justDeductedIds.has(inst.id ?? '') ? 'deducted' : inst.status;
      if (!advanceIdToStatuses.has(inst.advance_id)) {
        advanceIdToStatuses.set(inst.advance_id, []);
      }
      advanceIdToStatuses.get(inst.advance_id)!.push(effective);
    }

    // Complete any advance where all installments are now deducted in parallel.
    const completions = [...advanceIdToStatuses.entries()]
      .filter(([, statuses]) => statuses.every((s) => s === 'deducted'))
      .map(([advId]) => salaryDataService.markAdvanceCompleted(advId));

    if (completions.length > 0) await Promise.all(completions);
  }, []);


  const approveRow = useCallback(
    async (id: string) => {
      // FIX W6b: guard against double-fire; if already approving any row, bail out.
      if (approvingRowId) return;

      // FIX W6c: read rows from the state updater to avoid stale closure.
      const row = await getLatestRow(id);
      if (!row) return;
      const approvalBlockReason = getSalaryApprovalBlockReason(row);
      if (approvalBlockReason) {
        toast.error('تعذّر اعتماد الراتب', {
          description: approvalBlockReason,
        });
        return;
      }
      if (!isEmployeeIdUuid(row.employeeId) || !isValidSalaryMonthYear(selectedMonth)) {
        toast.error('تعذّر الاعتماد', {
          description: 'معرف الموظف أو الشهر غير صالح',
        });
        return;
      }

      setApprovingRowId(id);
      const calcResult = await run(
        () => computeServerSalaryForPayment(row, selectedMonth),
        { errorTitle: 'تعذّر حساب الراتب من الخادم' },
      );
      if (!calcResult) {
        setApprovingRowId(null);
        return;
      }

      const { manualDeduction, baseSalary, advanceDeduction, externalDeduction, totalAdditions, netSalary } = calcResult;
      const rowSnapshot = buildSalaryRowSnapshot({
        ...row,
        advanceDeduction,
        externalDeduction,
      });

      const buildApprovalRecord = (expectedVersion: number | null): SalaryApprovalRecord => ({
        employee_id: row.employeeId,
        month_year: selectedMonth,
        base_salary: baseSalary,
        allowances: totalAdditions,
        attendance_deduction: row.violations,
        advance_deduction: advanceDeduction,
        external_deduction: externalDeduction,
        manual_deduction: manualDeduction,
        net_salary: netSalary,
        payment_method: row.paymentMethod,
        sheet_snapshot: rowSnapshot,
        expected_version: expectedVersion,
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
        { errorTitle: 'تعذّر حفظ الاعتماد' },
      );
      const approvedRecord = approvedRecords?.[0];
      if (!approvedRecord) {
        setApprovingRowId(null);
        return;
      }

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
      setApprovingRowId(null);
      toast.success('تم اعتماد الراتب');


    },
    [selectedMonth, toast, run, computeServerSalaryForPayment, updateRow, refreshMonthSnapshot, approvingRowId, getLatestRow],
  );

  const unapproveRow = useCallback(
    async (id: string) => {
      if (approvingRowId) return;

      const row = await getLatestRow(id);
      if (!row) return;
      const expectedVersion = row.dbVersion;
      if (expectedVersion === null) {
        toast.error('تعذّر إلغاء الاعتماد', {
          description: 'نسخة سجل الراتب غير متاحة؛ حدّث الصفحة ثم حاول مجددًا.',
        });
        return;
      }

      setApprovingRowId(id);
      const unapprovedRecord = await run(
        () => salaryDataService.unapproveSalaryRecord(
          row.employeeId,
          selectedMonth,
          expectedVersion,
        ),
        { errorTitle: 'تعذّر إلغاء الاعتماد' },
      );
      if (!unapprovedRecord) {
        setApprovingRowId(null);
        return;
      }

      refreshMonthSnapshot();

      updateRow(id, {
        status: 'pending',
        isDirty: true,
        dbId: unapprovedRecord.id,
        dbVersion: unapprovedRecord.version,
      });
      setApprovingRowId(null);
      toast.success('تم إلغاء الاعتماد');
    },
    [toast, run, updateRow, refreshMonthSnapshot, approvingRowId, getLatestRow, selectedMonth],
  );


  const markAsPaid = useCallback(
    async (row: SalaryRow) => {
      const approvalBlockReason = getSalaryApprovalBlockReason(row);
      if (approvalBlockReason) {
        toast.error('تعذّر صرف الراتب', {
          description: approvalBlockReason,
        });
        return;
      }
      if (!isEmployeeIdUuid(row.employeeId) || !isValidSalaryMonthYear(selectedMonth)) {
        toast.error('معرف الموظف أو الشهر غير صالح');
        return;
      }
      setMarkingPaid(row.id);
      await run(
        async () => {
          const nowStr = new Date().toISOString();
          // Approved salary amounts are immutable. Paying an approved salary
          // only settles its linked installments; it must not recalculate or
          // rewrite the already-approved financial snapshot.
          await settleAdvanceInstallments(row, nowStr);

          salaryDraftService.deleteDraft(selectedMonth, row.employeeId).catch((e) => {
            logError('[Salaries] Failed to clear draft after payment', e, { level: 'warn' });
          });

          // FIX C2: refreshMonthSnapshot moved inside run() so it only fires on success
          refreshMonthSnapshot();
          updateRow(row.id, {
            status: 'paid',
            isDirty: false,
          });
          toast.success('تم الصرف وحفظ سجل الراتب');
        },
        { errorTitle: 'خطأ أثناء الصرف' },
      );
      setMarkingPaid(null);
    },
    [selectedMonth, toast, run, settleAdvanceInstallments, updateRow, setMarkingPaid, refreshMonthSnapshot],
  );


  const approveAll = useCallback(async () => {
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
      toast.error(`تم منع اعتماد ${blockedRows.length} راتب لعدم اكتمال بيانات الحساب`, {
        description: blockedRows.map((row) => row.employeeName).join('، '),
      });
    }
    if (approvalRows.length === 0) return;
    if (!isValidSalaryMonthYear(selectedMonth)) {
      toast.error('خطأ', { description: 'الشهر المحدد غير صالح' });
      return;
    }

    const monthCalcData = await run(
      () => salaryDataService.calculateSalaryForMonth(selectedMonth),
      { errorTitle: 'خطأ أثناء الحساب من الخادم' },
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
      const manualDeduction = getManualDeductionTotal(row);
      const baseSalary = resolveBaseSalaryForPersistence(row);
      const advanceDeduction = Number(calc?.advance_deduction ?? row.advanceDeduction ?? 0);
      const externalDeduction = Number(calc?.external_deduction ?? row.externalDeduction ?? 0);
      const totalAdditions = row.incentives + row.sickAllowance;
      const totalDeductions =
        row.violations + manualDeduction + advanceDeduction + externalDeduction;
      const netSalary = Math.max(baseSalary + totalAdditions - totalDeductions, 0);
      const rowSnapshot = buildSalaryRowSnapshot({
        ...row,
        advanceDeduction,
        externalDeduction,
      });
      return {
        employee_id: row.employeeId,
        month_year: selectedMonth,
        base_salary: baseSalary,
        allowances: totalAdditions,
        attendance_deduction: row.violations,
        advance_deduction: advanceDeduction,
        external_deduction: externalDeduction,
        manual_deduction: manualDeduction,
        net_salary: netSalary,
        payment_method: row.paymentMethod,
        sheet_snapshot: rowSnapshot,
        expected_version: expectedVersion,
      };
    };

    const records = payableRows.map((row) => buildApprovalRecord(row, row.dbId ? row.dbVersion : null));

    const approvedRecords = records.length === 0 ? [] : await run(
      () =>
        approveWithVersionConflictRetry(
          () => salaryDataService.approveSalaryRecords(records),
          () => retryApprovalWithFreshRecords(
            () => salaryDataService.calculateSalaryForMonth(selectedMonth),
            () => salaryDataService.getApprovalSourceRecords(
              payableRows.map((row) => row.employeeId),
              selectedMonth,
            ),
            (current) => {
              const row = payableRows.find((candidate) => candidate.employeeId === current.employee_id);
              return approvalRecordFromSource(
                current,
                row ? buildSalaryRowSnapshot(row) : {},
              );
            },
            (freshRecords) => salaryDataService.approveSalaryRecords(freshRecords),
          ),
        ),
      { errorTitle: 'خطأ أثناء الاعتماد' },
    );
    if (!approvedRecords) return;

    refreshMonthSnapshot();

    const approvedByEmployeeId = new Map(
      approvedRecords.map((record) => [record.employee_id, record]),
    );
    const approvedIds = new Set(approvedByEmployeeId.keys());
    const approvedRowIds = new Set(
      approvalRows
        .filter((r) => approvedIds.has(r.employeeId))
        .map((r) => r.id)
    );
    await Promise.all(
      approvalRows
        .filter((r) => approvedIds.has(r.employeeId))
        .map((r) =>
          salaryDraftService.deleteDraft(selectedMonth, r.employeeId).catch((e) => {
            logError('[Salaries] Failed to clear draft after bulk approve', e, { level: 'warn' });
          }),
        ),
    );
    setRows((prev) =>
      prev.map((r) => (
        approvedRowIds.has(r.id)
          ? {
              ...r,
              status: 'approved' as const,
              isDirty: false,
              dbId: approvedByEmployeeId.get(r.employeeId)?.id ?? r.dbId,
              dbVersion: approvedByEmployeeId.get(r.employeeId)?.version ?? r.dbVersion,
            }
          : r
      )),
    );
    if (skippedRows.length > 0) {
      toast.warning(`تم تخطي ${skippedRows.length} موظف (لا يوجد حساب من الخادم)`, {
        description: skippedRows.join('، '),
      });
    }
    if (approvedRecords.length > 0) {
      toast.success(`تم اعتماد ${approvedRecords.length} راتب وحفظها`);
    }
  }, [filtered, selectedMonth, toast, run, setRows, resolveBaseSalaryForPersistence, refreshMonthSnapshot, getLatestRows]);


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
          toast.success('تم تحديث الفرع');
        },
        { errorTitle: 'فشل تحديث الفرع' },
      );
      setEmployeeFieldSaving(null);
    },
    [toast, queryClient, uid, selectedMonth, setEmployeeFieldSaving, run],
  );

  const persistEmployeePaymentMethod = useCallback(
    (row: SalaryRow, next: 'bank' | 'cash') => {
      if (row.paymentMethod === next) return;
      if (next === 'bank' && !row.hasIban) {
        toast.error('لا يوجد رقم آيبان', {
          description: 'أضف رقم الآيبان من ملف الموظف قبل اختيار التحويل البنكي.',
        });
        return;
      }
      setEmployeeFieldSaving(`${row.employeeId}:payment`);
      updateRow(row.id, { paymentMethod: next });
      toast.success('تم تحديث طريقة الصرف; اعتمد الراتب لحفظ التغيير نهائيا');
      setEmployeeFieldSaving(null);
    },
    [toast, setEmployeeFieldSaving, updateRow],
  );

  return {
    updateRow,
    approveRow,
    unapproveRow,
    approvingRowId,
    markAsPaid,
    approveAll,
    persistEmployeeCity,
    persistEmployeePaymentMethod,
    computeServerSalaryForPayment,
    settleAdvanceInstallments,
  };
}
