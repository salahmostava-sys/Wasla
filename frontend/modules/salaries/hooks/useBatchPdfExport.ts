import { useEffect, useRef } from 'react';
import { months } from '@modules/salaries/lib/salaryMonths';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type JSZip from 'jszip';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';
import { generateSalarySlipBlob } from '@modules/salaries/lib/generateSalarySlipBlob';
import { logError } from '@shared/lib/logger';
import { tl as tlNow } from '@app/i18n/literals';

/**
 * Manages sequential batch PDF generation for salary slips.
 * Generates one PDF per row via iframe + jsPDF, adds to ZIP, then downloads.
 */
export function useBatchPdfExport(params: {
  batchQueue: SalaryRow[];
  batchIndex: number;
  batchZip: JSZip | null;
  selectedMonth: string;
  projectName: string;
  template: SalarySlipTemplate | null;
  setBatchQueue: React.Dispatch<React.SetStateAction<SalaryRow[]>>;
  setBatchIndex: React.Dispatch<React.SetStateAction<number>>;
  setBatchZip: React.Dispatch<React.SetStateAction<JSZip | null>>;
  toast: (opts: { title: string; variant?: 'default' | 'destructive' | 'warning' }) => unknown;
}) {
  const {
    batchQueue, batchIndex, batchZip, selectedMonth, projectName, template,
    setBatchQueue, setBatchIndex, setBatchZip, toast,
  } = params;
  const { branding } = useCompanyBranding();
  const failedSlipCountRef = useRef(0);

  useEffect(() => {
    // Cancellation is per run. A shared ref reset to false at the start of each run let a
    // slip still rendering from the previous run see "not aborted", add itself and bump
    // the index a second time — duplicating one employee and skipping the next.
    let cancelled = false;

    if (batchQueue.length === 0 || !batchZip) return;

    if (batchIndex === 0) {
      failedSlipCountRef.current = 0;
    }

    // All done — generate and download ZIP
    if (batchIndex >= batchQueue.length) {
      const generatedSlipCount = Object.keys(batchZip.files).length;
      if (generatedSlipCount === 0) {
        toast({ title: tlNow('تعذر إنشاء كشوف الرواتب. لم يتم تنزيل ملف ZIP فارغ.'), variant: 'destructive' });
        setBatchQueue([]);
        setBatchIndex(0);
        setBatchZip(null);
        return;
      }
      const [y, m] = selectedMonth.split('-');
      void batchZip.generateAsync({ type: 'blob' }).then(blob => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `كشوف_رواتب_${m}_${y}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        const failedCount = failedSlipCountRef.current;
        const message = failedCount > 0
          ? tlNow('تم تحميل {{generatedSlipCount}} كشف وتعذر إنشاء {{failedCount}}', { generatedSlipCount, failedCount })
          : tlNow('تم تحميل {{generatedSlipCount}} كشف راتب في ملف ZIP', { generatedSlipCount });
        // Some slips failed: still a download, but not an all-clear.
        toast(failedCount > 0 ? { title: message, variant: 'warning' } : { title: message });
        setBatchQueue([]);
        setBatchIndex(0);
        setBatchZip(null);
      });
      return () => {
        cancelled = true;
      };
    }

    // Process one slip at a time
    const timer = setTimeout(async () => {
      if (cancelled) return;

      try {
        const row = batchQueue[batchIndex];
        const monthLabel = months.find(m => m.v === selectedMonth)?.l || selectedMonth;
        const pdfBlob = await generateSalarySlipBlob(row, monthLabel, projectName, branding, template);
        if (cancelled) return;
        if (pdfBlob.size === 0) throw new Error('Generated salary slip PDF is empty');
        const safeName = row.employeeName.replaceAll(/\s+/g, '_');
        const [y, m] = selectedMonth.split('-');
        batchZip.file(`كشف_راتب_${safeName}_${m}_${y}.pdf`, pdfBlob);
        setBatchIndex(i => i + 1);
      } catch (error) {
        if (!cancelled) {
          failedSlipCountRef.current += 1;
          logError('[Salaries] Batch salary slip generation failed', error, { level: 'warn' });
          setBatchIndex(i => i + 1);
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [batchIndex, batchQueue, batchZip, selectedMonth, toast, projectName, branding, template, setBatchQueue, setBatchIndex, setBatchZip]);
}
