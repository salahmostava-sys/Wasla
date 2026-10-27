import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { formatCurrency } from '@shared/lib/formatters';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';

import { Button } from '@shared/components/ui/button';
import { Printer, Landmark, Banknote, BadgeCheck, TrendingDown } from 'lucide-react';
import type { CustomColumn } from '@shared/hooks/useAppColors';
import { statusLabels, statusStyles } from '@modules/salaries/lib/salaryConstants';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type React from 'react';
import { getPlatformActivitySummary, hasPlatformActivity } from '@modules/salaries/lib/salaryUtils';
import type { SalaryCustomColumn } from './salaryTableLayout';
import { useTl } from '@app/i18n/literals';

interface SalaryDetailDialogProps {
  detailRow: SalaryRow;
  computeRow: (r: SalaryRow) => { totalPlatformSalary: number; totalAdditions: number; totalWithSalary: number; totalDeductions: number; netSalary: number; remaining: number };
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string; cellBg: string; valueColor: string; focusBorder: string }>;
  appCustomColumns: Record<string, CustomColumn[]>;
  selectedMonth: string;
  monthLabel: string;
  setDetailRow: React.Dispatch<React.SetStateAction<SalaryRow | null>>;
  setPayslipRow: React.Dispatch<React.SetStateAction<SalaryRow | null>>;
}

export function SalaryDetailDialog(props: Readonly<SalaryDetailDialogProps>) {
  const tl = useTl();
  const {
    detailRow,
    computeRow,
    platforms,
    platformColors,
    appCustomColumns,
    monthLabel,
    setDetailRow,
    setPayslipRow,
  } = props;

  const c = computeRow(detailRow);
  const allCustomCols: SalaryCustomColumn[] = [];
  platforms.forEach(p => {
    (appCustomColumns[p] || []).forEach(col => {
      allCustomCols.push({ appName: p, key: col.key, label: col.label, fullKey: `${p}___${col.key}`, columnType: col.column_type ?? 'deduction' });
    });
  });

  return (
    <Dialog open onOpenChange={() => setDetailRow(null)}>
      <DialogContent dir="rtl" className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold flex-shrink-0">
              {detailRow.employeeName.slice(0, 1)}
            </div>
            {detailRow.employeeName}
            <span className={`${statusStyles[detailRow.status]} text-xs`}>{statusLabels[detailRow.status]}</span>
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="bg-muted/40 rounded-xl p-3 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
            <div><span className="text-muted-foreground">{tl('المسمى الوظيفي:')}{' '}</span><span className="font-semibold">{detailRow.jobTitle || '—'}</span></div>
            <div><span className="text-muted-foreground">{tl('رقم الهوية:')}{' '}</span><span className="font-semibold" dir="ltr">{detailRow.nationalId || '—'}</span></div>
            <div><span className="text-muted-foreground">{tl('المدينة:')}{' '}</span><span className="font-semibold">{detailRow.city || '—'}</span></div>
            <div><span className="text-muted-foreground">{tl('الشهر:')}{' '}</span><span className="font-semibold">{monthLabel}</span></div>
            <div><span className="text-muted-foreground">{tl('طريقة الصرف:')}{' '}</span><span className="inline-flex items-center gap-1 font-semibold">{detailRow.paymentMethod === 'bank' ? <><Landmark size={12} aria-hidden />{' '}{tl('بنكي')}</> : <><Banknote size={12} aria-hidden />{' '}{tl('كاش')}</>}</span></div>
            {detailRow.phone && <div><span className="text-muted-foreground">{tl('الهاتف:')}{' '}</span><span className="font-semibold" dir="ltr">{detailRow.phone}</span></div>}
            <div><span className="text-muted-foreground">{tl('أيام العمل:')}{' '}</span><span className="font-semibold">{tl('{{value}} يوم', { value: detailRow.workDays ?? 0 })}</span></div>
            {detailRow.bankAccount && <div><span className="text-muted-foreground">{tl('الحساب البنكي:')}{' '}</span><span className="font-semibold" dir="ltr">{detailRow.bankAccount}</span></div>}
            {(detailRow.fuelCost ?? 0) > 0 && <div><span className="text-muted-foreground">{tl('تكلفة البنزين:')}{' '}</span><span className="font-semibold">{tl('{{value}} ر.س', { value: detailRow.fuelCost?.toLocaleString('en-US') })}</span></div>}
            {(detailRow.kilometers ?? 0) > 0 && <div><span className="text-muted-foreground">{tl('الكيلومترات:')}{' '}</span><span className="font-semibold">{tl('{{value}} كم', { value: detailRow.kilometers.toLocaleString('en-US') })}</span></div>}
            {c.totalPlatformSalary > 0 && <div><span className="text-muted-foreground">{tl('الراتب الأساسي:')}{' '}</span><span className="font-semibold">{tl('{{value}} ر.س', { value: c.totalPlatformSalary.toLocaleString('en-US') })}</span></div>}
          </div>

          <div className="rounded-xl border border-success/20 bg-success/5 overflow-hidden">
            <div className="px-3 py-2 bg-success/10 border-b border-success/20">
              <p className="flex items-center gap-1.5 font-bold text-xs text-success uppercase tracking-wide"><BadgeCheck size={13} aria-hidden />{' '}{tl('النشاط والاستحقاقات')}</p>
            </div>
            <div className="divide-y divide-border/30">
              {platforms.map(p => {
                const metric = detailRow.platformMetrics[p];
                const activitySummary = getPlatformActivitySummary(metric);
                const salary = detailRow.platformSalaries[p] || 0;
                if (!hasPlatformActivity(metric) && salary === 0) return null;
                const pc = platformColors[p];
                return (
                  <div key={p} className="flex justify-between items-center px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: pc?.header || 'hsl(var(--primary))' }} />
                      <div>
                        <span className="font-medium text-xs text-foreground">{p}</span>
                        <span className="text-xs text-muted-foreground ms-1.5">{activitySummary}</span>
                      </div>
                    </div>
                    <span className="font-semibold text-xs" style={{ color: pc?.header || 'hsl(var(--primary))' }}>{formatCurrency(salary)}</span>
                  </div>
                );
              })}
              {!platforms.some((platform) => {
                const metric = detailRow.platformMetrics[platform];
                return hasPlatformActivity(metric) || (detailRow.platformSalaries[platform] || 0) > 0;
              }) && (
                <div className="px-3 py-4 text-center text-xs text-muted-foreground">{tl('لا يوجد نشاط مسجّل لهذا الشهر')}</div>
              )}
              {detailRow.incentives > 0 && (
                <div className="flex justify-between items-center px-3 py-2.5">
                  <span className="text-xs text-foreground">{tl('حوافز')}</span>
                  <span className="text-xs font-semibold text-success">+{formatCurrency(detailRow.incentives)}</span>
                </div>
              )}
              {detailRow.sickAllowance > 0 && (
                <div className="flex justify-between items-center px-3 py-2.5">
                  <span className="text-xs text-foreground">{tl('بدل مرضي')}</span>
                  <span className="text-xs font-semibold text-success">+{formatCurrency(detailRow.sickAllowance)}</span>
                </div>
              )}
              {allCustomCols
                .filter((column) => isCustomColumnAddition(column.columnType))
                .map((column) => {
                  const value = detailRow.customAdditions?.[column.fullKey] || 0;
                  if (value <= 0) return null;
                  return (
                    <div key={column.fullKey} className="flex justify-between items-center px-3 py-2.5">
                      <span className="text-xs text-foreground">{column.label}</span>
                      <span className="text-xs font-semibold text-success">+{formatCurrency(value)}</span>
                    </div>
                  );
                })}
            </div>
            <div className="flex justify-between items-center px-3 py-2.5 bg-success/15 font-bold">
              <span className="text-xs text-success">{tl('إجمالي الاستحقاقات')}</span>
              <span className="text-sm text-success">{formatCurrency(c.totalWithSalary)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-destructive/20 bg-destructive/5 overflow-hidden">
            <div className="px-3 py-2 bg-destructive/10 border-b border-destructive/20">
              <p className="flex items-center gap-1.5 font-bold text-xs text-destructive uppercase tracking-wide"><TrendingDown size={13} aria-hidden />{' '}{tl('الاستقطاعات')}</p>
            </div>
            <div className="divide-y divide-border/30">
              <div className="flex justify-between items-center px-3 py-2.5">
                <span className="text-xs text-foreground">{tl('قسط سلفة')}</span>
                <span className={`text-xs font-semibold ${detailRow.advanceDeduction > 0 ? 'text-destructive' : 'text-muted-foreground/40'}`}>
                  {detailRow.advanceDeduction > 0 ? `-${formatCurrency(detailRow.advanceDeduction)}` : '—'}
                </span>
              </div>
              {detailRow.advanceRemaining > 0 && (
                <div className="flex justify-between items-center px-3 py-2.5">
                  <span className="text-xs text-muted-foreground">{tl('رصيد السلفة المتبقي')}</span>
                  <span className="text-xs font-semibold text-warning">{formatCurrency(detailRow.advanceRemaining)}</span>
                </div>
              )}
              <div className="flex justify-between items-center px-3 py-2.5">
                <span className="text-xs text-foreground">{tl('خصومات خارجية')}</span>
                <span className={`text-xs font-semibold ${detailRow.externalDeduction > 0 ? 'text-destructive' : 'text-muted-foreground/40'}`}>
                  {detailRow.externalDeduction > 0 ? `-${formatCurrency(detailRow.externalDeduction)}` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-center px-3 py-2.5">
                <span className="text-xs text-foreground">{tl('مخالفات')}</span>
                <span className={`text-xs font-semibold ${detailRow.violations > 0 ? 'text-destructive' : 'text-muted-foreground/40'}`}>
                  {detailRow.violations > 0 ? `-${formatCurrency(detailRow.violations)}` : '—'}
                </span>
              </div>
              {allCustomCols.filter((column) => isCustomColumnDeduction(column.columnType)).map(col => {
                const v = detailRow.customDeductions?.[col.fullKey] || 0;
                return (
                  <div key={col.fullKey} className="flex justify-between items-center px-3 py-2.5">
                    <span className="text-xs text-foreground flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: platformColors[col.appName ?? '']?.header || 'hsl(var(--muted-foreground))' }} />
                      {col.label}
                      <span className="text-xs text-muted-foreground">({col.appName})</span>
                    </span>
                    <span className={`text-xs font-semibold ${v > 0 ? 'text-destructive' : 'text-muted-foreground/40'}`}>
                      {v > 0 ? `-${formatCurrency(v)}` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between items-center px-3 py-2.5 bg-destructive/15 font-bold">
              <span className="text-xs text-destructive">{tl('إجمالي الاستقطاعات')}</span>
              <span className="text-sm text-destructive">-{formatCurrency(c.totalDeductions)}</span>
            </div>
          </div>

          <div className="flex justify-between items-center py-3.5 bg-primary text-primary-foreground rounded-xl px-5">
            <span className="font-bold text-sm">{tl('صافي الراتب')}</span>
            <span className="text-xl font-semibold font-mono tabular-nums">{formatCurrency(c.netSalary)}</span>
          </div>

          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" size="sm" onClick={() => setDetailRow(null)}>{tl('إغلاق')}</Button>
            <Button size="sm" className="gap-1.5" onClick={() => { setPayslipRow(detailRow); setDetailRow(null); }}>
              <Printer size={13} />{' '}{tl('كشف الراتب')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}


