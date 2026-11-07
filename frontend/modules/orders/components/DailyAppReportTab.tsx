import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, FileSpreadsheet, FileText, Check } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Label } from '@shared/components/ui/label';
import { useDailyAppReportTab } from '@modules/orders/hooks/useDailyAppReportTab';
import { cn } from '@shared/lib/utils';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { ALL_APPS_REPORT_ID } from '@modules/orders/lib/dailyAppReportModel';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { useTl } from '@app/i18n/literals';

export const DailyAppReportTab = React.memo((props: Readonly<{ actionsContainer?: HTMLElement | null }>) => {
  const tl = useTl();
  const { actionsContainer } = props;
  const r = useDailyAppReportTab();
  const { t } = useTranslation();

  if (r.loading) {
    return (
      <SkeletonPage label={t('loading')} variant="section" />
    );
  }

  const dayArr = Array.from({ length: r.endDay - r.startDay + 1 }, (_, i) => r.startDay + i);

  const reportActions = (
    <div className="flex items-center gap-2">
      <Button
        onClick={r.printPdf}
        variant="outline"
        className="gap-1.5 h-9 text-xs rounded-lg shadow-2xs"
        disabled={!r.selectedApp}
      >
        <Printer size={14} />{' '}{tl('طباعة / PDF')}
      </Button>
      <Button
        onClick={r.exportExcel}
        className="gap-1.5 bg-success hover:bg-success/90 text-success-foreground h-9 text-xs rounded-lg shadow-2xs"
        disabled={!r.selectedApp}
      >
        <FileSpreadsheet size={14} />{' '}{tl('تنزيل Excel')}
      </Button>
    </div>
  );

  const placedReportActions = actionsContainer ? createPortal(reportActions, actionsContainer) : null;

  return (
    <div className="space-y-3">
      {placedReportActions}

      <div className="bg-card shadow-card border border-border/80 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          {/* Apps Selection */}
          <div className="flex items-center gap-3">
            <Label className="text-xs font-semibold text-muted-foreground whitespace-nowrap">{tl('اختر المنصة / التطبيق:')}</Label>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="ghost"
                type="button"
                onClick={() => r.setSelectedApp(ALL_APPS_REPORT_ID)}
                className={cn(
                  'h-8 rounded-lg border border-transparent px-3 text-xs font-medium shadow-2xs transition-colors',
                  r.selectedApp === ALL_APPS_REPORT_ID
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {tl('الكل')}
              </Button>
              {r.apps.map((app) => {
                const isSelected = r.selectedApp === app.id;
                const color = r.getAppColor(app.id);
                return (
                  <Button variant="ghost" type="button"
                    key={app.id}
                    onClick={() => r.setSelectedApp(app.id)}
                    className={cn(
                      'h-8 px-3 rounded-lg text-xs font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform] duration-200 border border-transparent shadow-2xs',
                      isSelected ? 'text-white' : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                    style={isSelected ? { backgroundColor: color, boxShadow: `0 3px 8px -2px ${color}` } : undefined}
                  >
                    {app.name}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Date Filters */}
          <div className="flex items-center gap-4 border-e border-border/60 pe-6">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">{tl('من يوم:')}</Label>
              <Select value={String(r.startDay)} onValueChange={(v) => r.setStartDay(Number(v))}>
                <SelectTrigger className="w-[74px] h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl" className="max-h-48">
                  {Array.from({ length: r.daysInMonth }, (_, i) => i + 1).map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">{tl('إلى يوم:')}</Label>
              <Select value={String(r.endDay)} onValueChange={(v) => r.setEndDay(Number(v))}>
                <SelectTrigger className="w-[74px] h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl" className="max-h-48">
                  {Array.from({ length: r.daysInMonth }, (_, i) => i + 1).map((d) => (
                    <SelectItem key={d} value={String(d)} disabled={d < r.startDay}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        {!actionsContainer && reportActions}
      </div>

      {/* Preview Table */}
      {r.selectedApp ? (
        <div className="bg-card shadow-card border border-border/80 rounded-xl overflow-hidden">
          <ScrollArea orientation="horizontal" className="w-full">
            <div className="min-w-max p-1">
              <table className="data-table w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 bg-muted/30">
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground sticky start-0 bg-muted/95 z-10 w-48 shadow-[1px_0_0_0_hsl(var(--border))]">
                      {tl('اسم المندوب')}
                    </th>
                    {dayArr.map((d) => (
                      <th key={d} className="py-3 px-1.5 font-semibold text-muted-foreground text-center min-w-[36px]">
                        {d}
                      </th>
                    ))}
                    <th className="py-3 px-1.5 font-semibold text-primary text-center">{tl('الإجمالي')}</th>
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('تارجت المندوب')}</th>
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('نسبة الإنجاز')}</th>
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('المتبقي')}</th>
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('متوقع تحقيق التارجت')}</th>
                    <th className="py-3 px-1.5 font-semibold text-muted-foreground min-w-[200px]">{tl('الملاحظات (التوصيات)')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {r.previewData.length > 0 ? (
                    r.previewData.map((row) => (
                      <tr key={row.empId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-1.5 font-medium text-foreground sticky start-0 bg-card z-10 shadow-[1px_0_0_0_hsl(var(--border)/0.4)]">
                          {row.empName}
                        </td>
                        {row.dailyVals.map((val, i) => (
                          <td key={dayArr[i]} className="py-3 px-1.5 text-center">
                            {val > 0 ? (
                              <span className="font-semibold text-primary">{val}</span>
                            ) : (
                              <span className="text-muted-foreground/60">-</span>
                            )}
                          </td>
                        ))}
                        <td className="py-3 px-1.5 text-center font-bold text-primary bg-primary/5 rounded-lg">
                          {row.total}
                        </td>
                        <td className="py-3 px-1.5 text-center font-medium text-muted-foreground">
                          {row.employeeTarget ?? '-'}
                        </td>
                        <td className="py-3 px-1.5 text-center font-semibold text-foreground">
                          {row.achievementPercentage === null ? '-' : `${row.achievementPercentage.toFixed(1)}%`}
                        </td>
                        <td className="py-3 px-1.5 text-center">
                          {row.employeeTarget != null && row.remaining != null ? (
                            <span className={row.remaining <= 0 ? 'flex items-center justify-center gap-1 text-success font-bold' : 'text-warning font-medium'}>
                              {row.remaining <= 0 ? <><Check size={12} aria-hidden />{' '}{tl('مكتمل')}</> : row.remaining}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/60">-</span>
                          )}
                        </td>
                        <td className="py-3 px-1.5 text-center">
                          {row.expectedToReachTarget === null ? (
                            <span className="text-muted-foreground/60">-</span>
                          ) : (
                            <span className={cn(
                              'inline-flex rounded-full px-2 py-1 text-xs font-semibold',
                              row.expectedToReachTarget
                                ? 'bg-success/10 text-success'
                                : 'bg-destructive/10 text-destructive',
                            )}>
                              {row.expectedToReachTarget ? tl('متوقع') : tl('غير متوقع')}
                              {row.projectedTotal !== null ? ` (${row.projectedTotal})` : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-1.5 text-muted-foreground">
                          {row.note || <span className="text-muted-foreground/60">--</span>}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={dayArr.length + 7} className="p-8 text-center text-muted-foreground">
                        {tl('لا توجد طلبات مسجلة لهذه المنصة في النطاق الزمني المحدد.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </ScrollArea>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-12 bg-card rounded-2xl border border-dashed border-border/60 text-muted-foreground">
          <FileText size={32} className="mb-3 opacity-20" />
          <p>{tl('يرجى اختيار المنصة لاستعراض التقرير')}</p>
        </div>
      )}
    </div>
  );
});

DailyAppReportTab.displayName = 'DailyAppReportTab';
