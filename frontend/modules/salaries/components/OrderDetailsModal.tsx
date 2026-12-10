import { formatCurrency } from '@shared/lib/formatters';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Package, Calculator, TrendingUp } from 'lucide-react';
import {
  getDisplayedBaseSalary,
  getPlatformActivitySummary,
  getSalaryRowActivitySummary,
  getSalaryRowActivityTotals,
  hasPlatformActivity,
} from '@modules/salaries/lib/salaryUtils';
import type { SalaryRow, SchemeData } from '@modules/salaries/types/salary.types';
import { tl, useTl } from '@app/i18n/literals';

interface OrderDetailsModalProps {
  row: SalaryRow;
  empPlatformScheme: Record<string, Record<string, SchemeData | null>>;
}

function getWorkTypeBadge(workType?: string | null) {
  if (workType === 'shift') return { label: tl('دوام'), className: 'bg-info/10 text-info border-info/20' };
  if (workType === 'hybrid') return { label: tl('مختلط'), className: 'bg-warning/10 text-warning border-warning/20' };
  return { label: tl('طلبات'), className: 'bg-primary/10 text-primary border-primary/20' };
}

export function OrderDetailsModal({ row, empPlatformScheme }: Readonly<OrderDetailsModalProps>) {
  const tl = useTl();
  const [open, setOpen] = useState(false);
  
  const totalActivity = Object.values(row.platformOrders).reduce((sum, count) => sum + count, 0);
  // Same source as the "الراتب الأساسي" table column and every payslip/export:
  // the scheme engine's platform breakdown, via getDisplayedBaseSalary().
  const totalSalary = getDisplayedBaseSalary(row);
  const activitySummary = getSalaryRowActivitySummary(row);
  const activityTotals = getSalaryRowActivityTotals(row);
  const platforms = row.registeredApps.filter((platform) => hasPlatformActivity(row.platformMetrics[platform]));
  
  
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button 
          variant="ghost" 
          size="sm" 
          className="h-7 gap-1 text-xs font-semibold hover:bg-primary/10"
          onClick={(e) => e.stopPropagation()}
        >
          <Package className="h-3.5 w-3.5" />
          <span>{totalActivity.toLocaleString('en-US')}</span>
          <span className="text-muted-foreground">{tl('نشاط')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            {tl('تفاصيل النشاط والراتب')}
          </DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          {/* Employee Info */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="font-semibold text-foreground">{row.employeeName}</div>
            <div className="text-xs text-muted-foreground">{row.jobTitle} • {row.nationalId}</div>
          </div>
          
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-primary/10 rounded-lg p-3 text-center">
              <div className="text-lg font-bold leading-tight text-primary">{activitySummary}</div>
              <div className="mt-1 text-xs text-muted-foreground">{tl('إجمالي النشاط')}</div>
            </div>
            <div className="bg-success/10 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold font-mono tabular-nums text-success">{formatCurrency(totalSalary)}</div>
              <div className="text-xs text-muted-foreground">{tl('الراتب الأساسي')}</div>
            </div>
          </div>
          
          {/* Platform Breakdown */}
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-muted/50 px-3 py-2 text-xs font-semibold border-b">
              {tl('تفصيل النشاط حسب المنصة')}
            </div>
            <div className="divide-y">
              {platforms.map(platform => {
                const metric = row.platformMetrics[platform];
                const activityLabel = getPlatformActivitySummary(metric);
                const orders = metric?.ordersCount || 0;
                const shiftDays = metric?.shiftDays || 0;
                const salary = row.platformSalaries[platform] || 0;
                const scheme = empPlatformScheme?.[row.employeeId]?.[platform];
                const avgPerOrder = orders > 0 ? salary / orders : 0;
                const avgPerShift = shiftDays > 0 ? salary / shiftDays : 0;
                const workTypeBadge = getWorkTypeBadge(metric?.workType);
                
                return (
                  <div key={platform} className="px-3 py-3 flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">{platform}</Badge>
                        <Badge variant="outline" className={`text-xs ${workTypeBadge.className}`}>
                          {workTypeBadge.label}
                        </Badge>
                        {scheme?.scheme_type === 'fixed_monthly' && (
                          <span className="text-xs text-muted-foreground">{tl('(راتب ثابت)')}</span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                        <span>{activityLabel}</span>
                        {metric?.workType === 'orders' && orders > 0 && (
                          <span>{' '}{tl('• متوسط: {{value}} ر.س / طلب', { value: avgPerOrder.toFixed(2) })}</span>
                        )}
                        {metric?.workType === 'shift' && shiftDays > 0 && (
                          <span>{' '}{tl('• متوسط: {{value}} ر.س / دوام', { value: avgPerShift.toFixed(2) })}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-start">
                      <div className="font-semibold">{activityLabel}</div>
                      <div className="text-xs text-success font-medium">
                        {formatCurrency(salary)}
                      </div>
                    </div>
                  </div>
                );
              })}
              
              {platforms.length === 0 && (
                <div className="px-3 py-4 text-center text-muted-foreground text-sm">
                  {tl('لا يوجد نشاط مسجل لهذا الشهر')}
                </div>
              )}
            </div>
          </div>
          
          {/* Calculation Formula */}
          <div className="bg-info/10 rounded-lg p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-info mb-2">
              <Calculator className="h-4 w-4" />
              {tl('طريقة حساب الراتب')}
            </div>
            <div className="text-xs space-y-1 text-muted-foreground">
              <p>{tl('• المنصات حسب الطلب تُحسب بالطلبات × الشريحة أو قاعدة التسعير.')}</p>
              <p>{tl('• منصات الدوام لا تدخل ضمن الطلبات اليومية، وتُحسب بعدد أيام الدوام المؤهلة.')}</p>
              <p>{tl('• المنصات المختلطة قد تجمع بين الدوام والطلبات حسب إعداد المنصة.')}</p>
            </div>
          </div>
          
          {/* Target Bonus Info */}
          {platforms.some(p => {
            const scheme = empPlatformScheme?.[row.employeeId]?.[p];
            return Boolean(
              scheme?.target_orders
              && scheme.target_bonus
              && scheme.target_bonus > 0
              && (row.platformMetrics[p]?.ordersCount || 0) >= scheme.target_orders,
            );
          }) && (
            <div className="bg-success/10 rounded-lg p-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-success" />
              <span className="text-xs text-success">
                {tl('تم تحقيق هدف الطلبات في إحدى المنصات - مكافأة إضافية مضافة!')}
              </span>
            </div>
          )}
        </div>

        {(activityTotals.orders > 0 || activityTotals.shiftDays > 0) && (
          <div className="px-1 pb-2 text-xs text-muted-foreground">
            {activityTotals.orders > 0 && <span>{tl('{{value}} طلب', { value: activityTotals.orders.toLocaleString('en-US') })}</span>}
            {activityTotals.orders > 0 && activityTotals.shiftDays > 0 && <span> • </span>}
            {activityTotals.shiftDays > 0 && <span>{tl('{{value}} دوام', { value: activityTotals.shiftDays.toLocaleString('en-US') })}</span>}
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            {tl('إغلاق')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
