import { useCallback, useRef } from 'react';
import type JSZip from 'jszip';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { MERGED_PDF_STYLES, buildMergedSalaryPageHtml } from '@modules/salaries/lib/salaryMergedPdf';
import { buildSalaryTablePrintHtml } from '@modules/salaries/lib/salaryPrintTemplate';
import { months } from '@modules/salaries/lib/salaryMonths';
import { loadJsZip } from '@modules/salaries/lib/salaryPdfLoaders';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';

// ─── Params ──────────────────────────────────────────────────────────────────

export interface UseSalaryPrintParams {
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => ReturnType<typeof computeSalaryRow>;
  selectedMonth: string;
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string; cellBg: string; valueColor: string; focusBorder: string }>;
  projectName: string;
  toast: typeof sonnerToast;
  setSalaryActionLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setBatchQueue: React.Dispatch<React.SetStateAction<SalaryRow[]>>;
  setBatchIndex: React.Dispatch<React.SetStateAction<number>>;
  setBatchZip: React.Dispatch<React.SetStateAction<JSZip | null>>;
  setBatchMonth: (month: string) => void;
  template: SalarySlipTemplate | null;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useSalaryPrint(params: UseSalaryPrintParams) {
  const {
    filtered,
    computeRow,
    selectedMonth,
    platforms,
    platformColors,
    projectName,
    toast,
    setSalaryActionLoading,
    setBatchQueue,
    setBatchIndex,
    setBatchZip,
    setBatchMonth,
    template,
  } = params;

  // FIX Q3 (replaces M6 useMemo): build the computeRow map lazily at call time,
  // not eagerly on every filtered change. Printing is rare — computing for all
  // rows on every scroll/filter is wasteful. The ref caches the last result so
  // repeated calls within the same filtered snapshot are still O(1).
  const computedRowsCacheRef = useRef<{ filtered: typeof filtered; map: Map<string, ReturnType<typeof computeRow>> } | null>(null);
  const getComputedRowsMap = useCallback(() => {
    if (computedRowsCacheRef.current?.filtered === filtered) {
      return computedRowsCacheRef.current.map;
    }
    const map = new Map(filtered.map((r) => [r.id, computeRow(r)]));
    computedRowsCacheRef.current = { filtered, map };
    return map;
  }, [filtered, computeRow]);

  // ── Print table ───────────────────────────────────────────────────────────

  const handlePrintTable = useCallback(() => {
    const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;
    if (filtered.length === 0) {
      toast.success('لا يوجد بيانات للطباعة');
      return;
    }

    const map = getComputedRowsMap();
    const html = buildSalaryTablePrintHtml({
      rows: filtered,
      platforms,
      platformColors,
      monthLabel,
      projectName,
      computeRow: (r) => map.get(r.id) ?? computeRow(r),
    });

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const win = globalThis.open(blobUrl, '_blank', 'width=1100,height=800');
    if (win) {
      win.onload = () => {
        win.focus();
        setTimeout(() => win.print(), 500);
      };
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    }
  }, [filtered, selectedMonth, platforms, platformColors, projectName, computeRow, toast, getComputedRowsMap]);

  // ── Merged PDF ────────────────────────────────────────────────────────────

  const exportMergedPDF = useCallback(() => {
    const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;
    const toPrint = filtered;
    if (toPrint.length === 0) {
      toast.success('لا يوجد بيانات');
      return;
    }

    const map = getComputedRowsMap();
    const pages = toPrint
      .map((row, idx) =>
        buildMergedSalaryPageHtml({
          row,
          computed: map.get(row.id) ?? computeRow(row),
          index: idx,
          monthLabel,
          template: template ?? undefined,
        }),
      )
      .join('\n');

    const mergedHtml = `<html dir="rtl"><head><meta charset="utf-8">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@300;400;500;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <title>كشوف الرواتب — ${monthLabel}</title>
    <style>${MERGED_PDF_STYLES}</style></head><body>${pages}</body></html>`;

    const blob = new Blob([mergedHtml], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const win = globalThis.open(blobUrl, '_blank');
    if (win) {
      win.onload = () => {
        win.focus();
        setTimeout(() => win.print(), 500);
      };
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    }
    toast.success(`📄 تم فتح ملف PDF مدمج لـ ${toPrint.length} مندوب`);
  }, [filtered, selectedMonth, computeRow, toast, getComputedRowsMap, template]);

  // ── Batch ZIP export ──────────────────────────────────────────────────────

  const startBatchZipExport = useCallback(async () => {
    if (filtered.length === 0) {
      toast.success('لا توجد بيانات للتصدير');
      return;
    }
    const JSZipCtor = await loadJsZip();
    const zip = new JSZipCtor();
    const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;
    setBatchMonth(monthLabel);
    setBatchZip(zip);
    setBatchIndex(0);
    setBatchQueue([...filtered]);
    toast.success(`⏳ جارٍ تجهيز ${filtered.length} كشف راتب...`, {
      description: 'يرجى الانتظار حتى يكتمل التحميل',
    });
  }, [filtered, selectedMonth, toast, setBatchMonth, setBatchZip, setBatchIndex, setBatchQueue]);

  // ── Toolbar wrapper ───────────────────────────────────────────────────────

  const runPrintTable = useCallback(() => {
    setSalaryActionLoading(true);
    try {
      handlePrintTable();
    } finally {
      setSalaryActionLoading(false);
    }
  }, [handlePrintTable, setSalaryActionLoading]);

  return {
    handlePrintTable,
    exportMergedPDF,
    startBatchZipExport,
    runPrintTable,
  };
}
