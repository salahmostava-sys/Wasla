import { useCallback, useRef } from 'react';
import type JSZip from 'jszip';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { buildSalaryTablePrintHtml } from '@modules/salaries/lib/salaryPrintTemplate';
import { months } from '@modules/salaries/lib/salaryMonths';
import { printInIframe } from '@shared/lib/printing';
import { loadJsZip } from '@modules/salaries/lib/salaryPdfLoaders';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import { tl as tlNow } from '@app/i18n/literals';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';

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
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useSalaryPrint(params: UseSalaryPrintParams) {
  const { branding } = useCompanyBranding();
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
      toast.success(tlNow('لا يوجد بيانات للطباعة'));
      return;
    }

    const map = getComputedRowsMap();
    const html = buildSalaryTablePrintHtml({
      rows: filtered,
      platforms,
      platformColors,
      monthLabel,
      projectName,
      branding,
      computeRow: (r) => map.get(r.id) ?? computeRow(r),
    });

    // The template is a complete document with its own head and fonts, so it
    // replaces the iframe's blank one. An iframe cannot be blocked like a popup.
    printInIframe({
      title: `${projectName} — ${monthLabel}`,
      printDelayMs: 500,
      render: (doc) => {
        doc.open();
        doc.write(html);
        doc.close();
      },
    });
  }, [filtered, selectedMonth, platforms, platformColors, projectName, branding, computeRow, toast, getComputedRowsMap]);

  // ── Batch ZIP export ──────────────────────────────────────────────────────

  const startBatchZipExport = useCallback(async () => {
    if (filtered.length === 0) {
      toast.success(tlNow('لا توجد بيانات للتصدير'));
      return;
    }
    const JSZipCtor = await loadJsZip();
    const zip = new JSZipCtor();
    const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;
    setBatchMonth(monthLabel);
    setBatchZip(zip);
    setBatchIndex(0);
    setBatchQueue([...filtered]);
    toast.success(tlNow('جارٍ تجهيز {{filteredCount}} كشف راتب…', { filteredCount: filtered.length }), {
      description: tlNow('يرجى الانتظار حتى يكتمل التحميل'),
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
    startBatchZipExport,
    runPrintTable,
  };
}
