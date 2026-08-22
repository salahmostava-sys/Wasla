import { useState, useRef, useEffect, useCallback } from 'react';
import { CheckCircle, Download, Eye, Globe, Loader2, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { getSlipTranslations, LANGUAGE_META } from '@shared/lib/salarySlipTranslations';
import { logError } from '@shared/lib/logger';
import { months } from '@modules/salaries/lib/salaryMonths';
import { buildSalarySlipHTML } from '@modules/salaries/lib/buildSalarySlipHTML';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { buildSlipFieldsFromRow, buildSlipPlatformRows, buildSlipEmployeeInfo } from '@modules/salaries/lib/buildSalarySlipFields';
import { getDisplayedBaseSalary } from '@modules/salaries/lib/salaryUtils';
import { previewSlipInIframe, exportSlipPDF } from '@modules/salaries/lib/salarySlipActions';
import { aiService, type SalaryAnalysisResponse } from '@services/aiService';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';
import { toast } from '@shared/components/ui/sonner';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { SalarySlipPayrollDeliveryStatus } from '@services/telegramService';
import { SalarySlipTelegramStatusBadge } from './SalarySlipTelegramStatusBadge';

export type PayslipModalProps = Readonly<{
  row: SalaryRow;
  onClose: () => void;
  onApprove: () => void;
  selectedMonth: string;
  companyName?: string;
  canApprove: boolean;
  canSendTelegram: boolean;
  telegramDeliveryStatus?: SalarySlipPayrollDeliveryStatus;
  onSendTelegram: () => void;
  onViewTelegramDelivery: () => void;
  template: SalarySlipTemplate | null;
}>;

export function PayslipModal({
  row,
  onClose,
  onApprove,
  selectedMonth,
  companyName,
  canApprove,
  canSendTelegram,
  telegramDeliveryStatus,
  onSendTelegram,
  onViewTelegramDelivery,
  template,
}: Readonly<PayslipModalProps>) {
  const { t: appT } = useTranslation();
  const t = getSlipTranslations(row.preferredLanguage);
  const meta = LANGUAGE_META[row.preferredLanguage];
  const dir = meta.dir;
  const previewRef = useRef<HTMLDivElement>(null);
  const { branding } = useCompanyBranding();
  const [exporting, setExporting] = useState(false);
  const [analysis, setAnalysis] = useState<SalaryAnalysisResponse | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;

  // Build dynamic fields from row data
  // FIX #4: use getDisplayedBaseSalary so admin employees with engineBaseSalary
  // but no platform orders get the correct salary on the payslip.
  const platforms = buildSlipPlatformRows(row);
  const totalPlatformSalary = getDisplayedBaseSalary(row);
  const totalEarnings = totalPlatformSalary + row.incentives + row.sickAllowance;
  const totalOrders = platforms.reduce((s, p) => s + p.orders, 0);
  const totalBonus = row.incentives + row.sickAllowance;
  const allDeductions = [
    row.advanceDeduction,
    row.externalDeduction,
    row.violations,
    ...Object.values(row.customDeductions || {}),
  ];
  const totalDeductions = allDeductions.reduce((s, d) => s + d, 0);
  const netSalary = totalEarnings - totalDeductions;
  const remaining = netSalary - row.transfer;

  const computed = {
    totalPlatformSalary,
    totalAdditions: row.incentives + row.sickAllowance,
    totalWithSalary: totalEarnings,
    totalDeductions,
    netSalary,
    remaining,
  };

  const fields = buildSlipFieldsFromRow(row, computed, t);
  // Fill in the month label for the info field
  const monthField = fields.find(f => f.key === 'month');
  if (monthField) monthField.value = monthLabel;

  const employeeInfo = buildSlipEmployeeInfo(row, monthLabel, companyName);

  useEffect(() => {
    let cancelled = false;
    setAnalysis(null);
    if (!aiService.isConfigured()) {
      setAnalysisLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setAnalysisLoading(true);
    aiService.analyzeSalary(totalPlatformSalary, totalOrders, totalBonus)
      .then((res) => {
        if (cancelled) return;
        setAnalysis(res);
        if (res.risk === 'underpaid') {
          toast.warning('تنبيه المحلل الذكي: ملاحظة انخفاض في المستحقات الحالية مقارنة بالأداء', {
            description: `الراتب المتوقع بناءً على المعايير: ${res.expected_salary} ر.س`,
            duration: 6000,
          });
        }
      })
      .catch((e) => {
        if (!cancelled) logError('[Salaries] AI Analysis failed', e);
      })
      .finally(() => {
        if (!cancelled) setAnalysisLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [row.id, totalBonus, totalOrders, totalPlatformSalary]);

  const slipHTML = buildSalarySlipHTML({
    employee: employeeInfo,
    fields,
    platforms,
    projectName: companyName,
    branding,
    template: template ? { ...template, selected_columns: (template.selected_columns ?? []) } : undefined,
    analysis: analysis || undefined,
  });

  // Render preview in iframe
  useEffect(() => {
    if (previewRef.current) {
      previewSlipInIframe(previewRef.current, slipHTML);
    }
  }, [slipHTML]);

  const handleExportPDF = useCallback(() => {
    setExporting(true);
    try {
      exportSlipPDF(slipHTML, `salary-slip-${row.employeeName}-${selectedMonth}.pdf`);
    } catch (e) {
      logError('[Salaries] PDF export failed', e, { level: 'warn' });
    } finally {
      // Slight delay since the print dialog may still be opening
      setTimeout(() => setExporting(false), 1000);
    }
  }, [slipHTML, row.employeeName, selectedMonth]);

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent dir={dir} className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {t.title} — <span className="text-foreground">{row.employeeName}</span>
            <span className="text-sm font-normal bg-primary/10 text-primary px-2 py-0.5 rounded-full flex items-center gap-1">
              <Globe size={12} /> {meta.flag} {meta.label}
            </span>
            {analysisLoading && <Loader2 className="animate-spin text-muted-foreground me-2" size={14} />}
            {analysis?.risk === 'underpaid' && (
              <span className="text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full animate-pulse">
                تحليل AI: مخاوف من انخفاض الراتب
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {/* Dynamic HTML Preview via iframe */}
        <div
          ref={previewRef}
          className="rounded-md border border-border overflow-hidden bg-white"
          style={{ minHeight: 500 }}
        />

        <div className="flex gap-2 justify-between pt-2">
          <Button variant="outline" onClick={onClose}>{t.close}</Button>
          <div className="flex gap-2">
            <SalarySlipTelegramStatusBadge status={telegramDeliveryStatus} />
            {telegramDeliveryStatus && (
              <Button variant="ghost" className="gap-2" onClick={onViewTelegramDelivery}>
                <Eye size={14} /> {appT('salarySlipViewDelivery')}
              </Button>
            )}
            {canApprove && (row.status === 'pending' || row.isDirty) && (
              <Button variant="default" className="gap-2" onClick={onApprove}>
                <CheckCircle size={14} /> {t.approve}
              </Button>
            )}
            {canSendTelegram && (
              <Button variant="outline" className="gap-2" onClick={onSendTelegram}>
                <Send size={14} /> {appT('salarySlipSendTelegram')}
              </Button>
            )}
            <Button onClick={handleExportPDF} disabled={exporting} className="gap-2">
              <Download size={14} /> {exporting ? '...' : t.printPdf}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
