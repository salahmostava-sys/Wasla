import { useCallback } from 'react';
import type React from 'react';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { TABLE_ACTIONS_IMPORT_MAX_BYTES } from '@shared/components/table/TableActions';
import {
  SALARY_IMPORT_TEMPLATE_HEADERS,
  parseSalaryImportWorkbook,
} from '@modules/salaries/lib/salaryExcelImport';
import { exportSalaryTableToExcel } from '@modules/salaries/lib/salaryExcelExport';
import { auditService } from '@services/auditService';
import { salaryDataService } from '@services/salaryDataService';
import { downloadAoaWorkbook } from '@shared/lib/xlsx';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type { SalaryTableColumnDefinition } from '@modules/salaries/lib/salaryTableColumns';
import type { CustomColumn } from '@shared/lib/customColumns';
import { runSafe } from '@shared/lib/logger';
import { useSafeAction } from '@shared/hooks/useSafeAction';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import { useTl, tl as tlNow } from '@app/i18n/literals';

// ─── Params ──────────────────────────────────────────────────────────────────

export interface UseSalaryIOParams {
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => ReturnType<typeof computeSalaryRow>;
  selectedMonth: string;
  toast: typeof sonnerToast;
  uid: string;
  queryClient: ReturnType<typeof import('@tanstack/react-query').useQueryClient>;
  salaryToolbarImportRef: React.RefObject<HTMLInputElement>;
  salaryActionLoading: boolean;
  setSalaryActionLoading: React.Dispatch<React.SetStateAction<boolean>>;
  platforms?: string[];
  appCustomColumns?: Record<string, CustomColumn[]>;
  columnDefinitions?: SalaryTableColumnDefinition[];
  visibleColumnIds?: ReadonlySet<string>;
  projectName?: string;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useSalaryIO(params: UseSalaryIOParams) {
  const tl = useTl();
  const {
    filtered,
    computeRow,
    selectedMonth,
    toast,
    uid,
    queryClient,
    salaryToolbarImportRef,
    salaryActionLoading,
    setSalaryActionLoading,
    platforms = [],
    appCustomColumns,
    columnDefinitions,
    visibleColumnIds,
    projectName,
  } = params;

  const { run } = useSafeAction({ toast, errorTitle: tl('فشل الاستيراد') });

  // ── Export Excel ──────────────────────────────────────────────────────────

  const exportExcel = useCallback(async () => {
    if (filtered.length === 0) {
      toast.error(tlNow('لا توجد بيانات للتصدير'));
      return;
    }
    await exportSalaryTableToExcel({
      rows: filtered,
      computeRow,
      selectedMonth,
      platforms,
      appCustomColumns,
      columnDefinitions,
      visibleColumnIds,
      projectName,
    });
    toast.success(tlNow('تم تصدير جدول الرواتب بنجاح'));
  }, [
    filtered,
    computeRow,
    selectedMonth,
    platforms,
    appCustomColumns,
    columnDefinitions,
    visibleColumnIds,
    projectName,
    toast,]);

  // ── Download template ─────────────────────────────────────────────────────
  // Headers only — a blank scaffold to fill in and re-import, not a data export.
  // (Populated data belongs to "تصدير Excel" / exportExcel above; keeping this one
  // empty is what actually differentiates the two menu items.)

  const downloadSalaryTemplate = useCallback(async () => {
    await downloadAoaWorkbook([Array.from(SALARY_IMPORT_TEMPLATE_HEADERS)], { sheetName: 'رواتب', fileName: 'قالب_استيراد_الرواتب.xlsx' });
  }, []);

  // ── Import from file ──────────────────────────────────────────────────────

  const handleSalaryImportFile = useCallback(
    async (file: File) => {
      setSalaryActionLoading(true);
      try {
        await run(async () => {
          const buf = await file.arrayBuffer();
          const { rows: parsed, parseErrors } = await parseSalaryImportWorkbook(buf, {
            defaultMonthYear: selectedMonth,
          });
          if (parsed.length === 0) {
            toast.error(tlNow('بيانات ناقصة في ملف الإكسيل'), {
              description: parseErrors.slice(0, 5).join(' · ') || tlNow('لا توجد صفوف صالحة'),
            });
            return;
          }
          const records = parsed.map((p) => p.record);
          await salaryDataService.upsertSalaryRecords(records);
          await auditService.logAdminAction({
            action: 'salary_records.import_excel',
            table_name: 'salary_records',
            record_id: null,
            meta: { count: parsed.length, month: selectedMonth },
          });
          // FIX C3: correct query key — was 'base-context', now 'context' to match useSalaryData
          await queryClient.invalidateQueries({
            queryKey: salaryQueryKeys.context(uid, selectedMonth),
          });
          toast.success(tlNow('تم استيراد {{parsedCount}} سجل بنجاح', { parsedCount: parsed.length }));
        });
      } finally {
        setSalaryActionLoading(false);
      }
    },
    [run, selectedMonth, toast, uid, queryClient, setSalaryActionLoading],
  );

  // ── Toolbar wiring ────────────────────────────────────────────────────────

  const runExportExcel = useCallback(async () => {
    setSalaryActionLoading(true);
    try {
      await exportExcel();
    } finally {
      setSalaryActionLoading(false);
    }
  }, [exportExcel, setSalaryActionLoading]);

  const openSalaryToolbarImport = useCallback(() => {
    if (salaryActionLoading) return;
    salaryToolbarImportRef.current?.click();
  }, [salaryActionLoading, salaryToolbarImportRef]);

  const onSalaryToolbarImportChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > TABLE_ACTIONS_IMPORT_MAX_BYTES) {
        toast.error(tlNow('خطأ'), { description: tlNow('حجم الملف يتجاوز 5 ميجابايت') });
        return;
      }
      const isValidFormat = /\.xlsx?$/i.test(file.name);
      if (!isValidFormat) {
        toast.error(tlNow('خطأ'), { description: tlNow('صيغة الملف غير مدعومة — استخدم xlsx أو xls') });
        return;
      }
      runSafe(handleSalaryImportFile(file), '[SalaryIO] import file failed');
    },
    [handleSalaryImportFile, toast],
  );

  return {
    exportExcel,
    downloadSalaryTemplate,
    handleSalaryImportFile,
    runExportExcel,
    openSalaryToolbarImport,
    onSalaryToolbarImportChange,
  };
}
