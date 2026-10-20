import { useCallback, useState } from 'react';
import { employeeService } from '@services/employeeService';
import { settingsHubService, type TradeRegisterWps } from '@services/settingsHubService';
import { downloadAoaWorkbook } from '@shared/lib/xlsx';
import {
  bankRows,
  buildWpsExport,
  canExportWps,
  mudadRows,
  toBankWpsAoa,
  toMudadCsv,
  type WpsBuildResult,
  type WpsEmployeeInput,
  type WpsEstablishment,
} from '@modules/salaries/lib/wpsExport';
import type { QiwaComponents } from '@modules/salaries/lib/qiwaContract';
import type { MergedPdfComputed, SalaryRow } from '@modules/salaries/types/salary.types';
import { logError } from '@shared/lib/logger';
import type { toast as sonnerToast } from '@shared/components/ui/sonner';
import { useTl } from '@app/i18n/literals';

export type WpsFormat = 'mudad' | 'bank';

// UTF-8 byte-order mark, so Excel/Mudad read the Arabic CSV as UTF-8.
const UTF8_BOM = '\uFEFF';

interface UseWpsExportParams {
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => MergedPdfComputed;
  selectedMonth: string;
  /** The client company name (from system settings), used in the bank file header. */
  companyName: string;
  toast: typeof sonnerToast;
}

function toEstablishment(record: TradeRegisterWps | null, companyName: string): WpsEstablishment {
  return {
    companyName: record?.name?.trim() || companyName,
    molEstablishmentNumber: record?.mol_establishment_number ?? '',
    employerIban: record?.employer_iban ?? '',
    employerBankCode: record?.employer_bank_code ?? null,
  };
}

function downloadTextFile(text: string, fileName: string, mime: string) {
  const blob = new Blob([UTF8_BOM + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function useWpsExport({ filtered, computeRow, selectedMonth, companyName, toast }: UseWpsExportParams) {
  const tl = useTl();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<WpsBuildResult | null>(null);
  const [establishment, setEstablishment] = useState<WpsEstablishment | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Fetch data + build the WPS result (without downloading) for the preview dialog.
  const openWpsDialog = useCallback(async () => {
    setDialogOpen(true);
    setPreview(null);
    setPreviewLoading(true);
    try {
      const [employees, establishmentRecord] = await Promise.all([
        employeeService.getActiveForSalaryContext(),
        settingsHubService.getTradeRegisterForWps(),
      ]);

      const ibanById = new Map<string, string>();
      const qiwaById = new Map<string, QiwaComponents>();
      // NULL stays NULL (unknown); only explicit numbers become values.
      const toNum = (v: number | null | undefined): number | null =>
        v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
      for (const e of employees as Array<{
        id: string;
        iban: string | null;
        bank_account_number: string | null;
        qiwa_basic_salary: number | null;
        qiwa_housing_allowance: number | null;
        qiwa_transport_allowance: number | null;
        qiwa_other_cash_allowances: number | null;
      }>) {
        ibanById.set(e.id, (e.iban || e.bank_account_number || '').trim());
        qiwaById.set(e.id, {
          basic: toNum(e.qiwa_basic_salary),
          housing: toNum(e.qiwa_housing_allowance),
          transport: toNum(e.qiwa_transport_allowance),
          otherCash: toNum(e.qiwa_other_cash_allowances),
        });
      }

      const inputs: WpsEmployeeInput[] = filtered.map((r) => {
        const c = computeRow(r);
        return {
          employeeId: r.employeeId,
          name: r.employeeName,
          nationalId: r.nationalId,
          iban: ibanById.get(r.employeeId) ?? '',
          paymentMethod: r.paymentMethod,
          basicSalary: c.totalPlatformSalary,
          otherAllowances: c.totalAdditions,
          deductions: c.totalDeductions,
          netSalary: c.netSalary,
          qiwa: qiwaById.get(r.employeeId) ?? { basic: null, housing: null, transport: null, otherCash: null },
        };
      });

      setEstablishment(toEstablishment(establishmentRecord, companyName));
      setPreview(buildWpsExport(inputs));
    } catch (err: unknown) {
      logError('[WPS] preview failed', err);
      toast.error(tl('تعذّر تجهيز معاينة حماية الأجور'));
      setDialogOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  }, [filtered, computeRow, companyName, toast, tl]);

  const downloadWps = useCallback(
    async (format: WpsFormat) => {
      if (!preview) return;
      // Fail closed: never export while any employee is missing Qiwa contract data.
      if (!canExportWps(preview)) {
        toast.error(tl('لا يمكن إنشاء ملف حماية الأجور.'), {
          description: tl('بيانات عقد قوى غير مكتملة لعدد {{count}} موظفين.', { count: preview.blocked.length }),
        });
        return;
      }
      const rows = format === 'mudad' ? mudadRows(preview) : bankRows(preview);
      if (rows.length === 0) return;
      setDownloading(true);
      try {
        if (format === 'mudad') {
          const csv = toMudadCsv(rows, selectedMonth);
          downloadTextFile(csv, `WPS_Mudad_${selectedMonth}.csv`, 'text/csv;charset=utf-8;');
        } else {
          const est = establishment ?? toEstablishment(null, companyName);
          await downloadAoaWorkbook(toBankWpsAoa(rows, est, selectedMonth), { sheetName: 'WPS', fileName: `WPS_Bank_${selectedMonth}.xlsx` });
        }
        toast.success(tl('تم تصدير ملف حماية الأجور'), { description: tl('{{rowsCount}} موظف', { rowsCount: rows.length }) });
        setDialogOpen(false);
      } catch (err: unknown) {
        logError('[WPS] download failed', err);
        toast.error(tl('تعذّر تصدير ملف حماية الأجور'));
      } finally {
        setDownloading(false);
      }
    },
    [preview, establishment, selectedMonth, companyName, toast, tl],
  );

  return {
    dialogOpen,
    setDialogOpen,
    previewLoading,
    preview,
    downloading,
    openWpsDialog,
    downloadWps,
  };
}
