import type React from 'react';
import { Loader2, TrendingUp } from 'lucide-react';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import type { App } from '@modules/orders/types';
import { Input } from '@shared/components/ui/input';
import { cn } from '@shared/lib/utils';

type Props = Readonly<{
  loading: boolean;
  apps: App[];
  appColorsList: AppColorData[];
  employeesCount: number;
  grandTotal: number;
  targets: Record<string, string>;
  setTargets: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  employeeTargets: Record<string, string>;
  setEmployeeTargets: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  appGrandTotal: (appId: string) => number;
  saveTargets: (appId: string, appTarget: string, employeeTarget: string) => void | Promise<void>;
  savingTarget: string | null;
  canEdit: boolean;
  isMonthLocked: boolean;
}>;

export function MonthSummaryStats(props: Readonly<Props>) {
  const {
    loading,
    apps,
    appColorsList,
    employeesCount,
    grandTotal,
    targets,
    setTargets,
    employeeTargets,
    setEmployeeTargets,
    appGrandTotal,
    saveTargets,
    savingTarget,
    canEdit,
    isMonthLocked,
  } = props;

  if (loading || apps.length === 0) return null;

  return (
    <div className="flex flex-wrap items-stretch gap-2.5">
      {/* Grand Total Card */}
      <div data-summary-tone="primary" className="summary-tone-card bg-card border border-primary/30 p-2.5 flex flex-col justify-between rounded-xl shadow-2xs min-w-[130px]">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs text-muted-foreground font-medium">إجمالي الشهر</span>
          <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <TrendingUp size={13} className="text-primary" />
          </div>
        </div>
        <div className="mt-1">
          <p className="text-base font-bold text-foreground leading-tight tabular-nums">
            {grandTotal.toLocaleString('en-US')}{' '}
            <span className="text-xs font-normal text-muted-foreground">طلب</span>
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {employeesCount} مندوب
          </p>
        </div>
      </div>

      {/* Platform Cards */}
      {apps.map((app) => {
        const c = getAppColor(appColorsList, app.name);
        const total = appGrandTotal(app.id);
        const targetVal = Number.parseInt(targets[app.id] || '0', 10) || 0;
        const isOverTarget = targetVal > 0 && total >= targetVal;
        const percent = targetVal > 0 ? Math.min(Math.round((total / targetVal) * 100), 100) : 0;
        const rawPercent = targetVal > 0 ? Math.round((total / targetVal) * 100) : null;
        const isSaving = savingTarget === app.id;

        return (
          <div
            key={app.id}
            data-summary-tone="brand"
            style={{ '--card-accent-color': c.solid } as React.CSSProperties}
            className="summary-tone-card bg-card border border-border/70 hover:border-border/90 p-2.5 flex flex-col justify-between gap-2 rounded-xl shadow-2xs min-w-[210px] transition-all"
          >
            {/* Top Row: Platform Badge + Orders Count + Percentage */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="text-[11px] px-2 py-0.5 rounded-md font-bold shrink-0 shadow-2xs"
                  style={{ backgroundColor: c.solid, color: c.solidText }}
                >
                  {app.name}
                </span>
                <span className="text-sm font-bold tabular-nums text-foreground">
                  {total.toLocaleString('en-US')}
                  <span className="text-[10px] font-normal text-muted-foreground ms-1">طلب</span>
                </span>
              </div>
              {rawPercent !== null && (
                <span
                  className={cn(
                    'text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0',
                    isOverTarget
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {rawPercent}%
                </span>
              )}
            </div>

            {/* Progress Bar */}
            {targetVal > 0 ? (
              <div className="h-1.5 w-full bg-muted/80 rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300',
                    isOverTarget ? 'bg-emerald-500' : 'bg-primary'
                  )}
                  style={{ width: `${percent}%` }}
                />
              </div>
            ) : (
              <div className="h-1.5 w-full" />
            )}

            {/* Bottom Row: Target Inputs with Micro-Labels */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50 text-[11px]">
              {/* Platform Target */}
              <div className="flex items-center gap-1">
                <span className="text-muted-foreground text-[10px] whitespace-nowrap">المنصة:</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  placeholder="هدف المنصة"
                  title="هدف المنصة الإجمالي"
                  value={targets[app.id] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString()).replace(/\D/g, '');
                    setTargets((prev) => ({ ...prev, [app.id]: val }));
                  }}
                  onBlur={(e) => { saveTargets(app.id, e.target.value, employeeTargets[app.id] ?? ''); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { saveTargets(app.id, targets[app.id] ?? '0', employeeTargets[app.id] ?? ''); } }}
                  disabled={!canEdit || isMonthLocked}
                  className="h-6 w-14 rounded-md border-border/80 bg-muted/30 px-1 text-center text-xs font-semibold tabular-nums shadow-2xs focus-visible:ring-1 focus-visible:ring-primary"
                />
              </div>

              {/* Rider Target */}
              <div className="flex items-center gap-1">
                <span className="text-muted-foreground text-[10px] whitespace-nowrap">المندوب:</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  placeholder="هدف المندوب"
                  title="هدف المندوب الواحد"
                  value={employeeTargets[app.id] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString()).replace(/\D/g, '');
                    setEmployeeTargets((prev) => ({ ...prev, [app.id]: val }));
                  }}
                  onBlur={(e) => { saveTargets(app.id, targets[app.id] ?? '0', e.target.value); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { saveTargets(app.id, targets[app.id] ?? '0', employeeTargets[app.id] ?? ''); } }}
                  disabled={!canEdit || isMonthLocked}
                  className="h-6 w-12 rounded-md border-border/80 bg-muted/30 px-1 text-center text-xs font-semibold tabular-nums shadow-2xs focus-visible:ring-1 focus-visible:ring-primary"
                />
              </div>

              {isSaving && <Loader2 size={12} className="animate-spin text-muted-foreground shrink-0" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
