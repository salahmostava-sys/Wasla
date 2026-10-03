import { Award, Flame, TrendingUp, TrendingDown, Users } from 'lucide-react';
import type { PerformanceDashboardResponse } from '@services/performanceService';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly summary: PerformanceDashboardResponse['summary'];
  readonly comparison: PerformanceDashboardResponse['comparison'];
  readonly onRiderClick?: (riderId: string) => void;
}

export function DashboardOperationalPulseBar({ summary, comparison, onRiderClick }: Props) {
  const { topPerformerToday, topPerformerMonth, activeRiders, activeEmployees } = summary;
  const { month, week } = comparison;

  const fleetParticipationPct = activeEmployees > 0
    ? Math.round((activeRiders / activeEmployees) * 100)
    : 0;

  const monthGrowthIsPositive = (month?.growthPct ?? 0) >= 0;
  const weekGrowthIsPositive = (week?.growthPct ?? 0) >= 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {/* 1. نجم اليوم */}
      <div data-summary-tone="warning" className="summary-tone-card bg-card p-3.5 shadow-card rounded-2xl border border-border/40 hover:border-border/80 transition-all flex items-center justify-between gap-3 group">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Flame className="w-5 h-5 fill-amber-500/20" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-muted-foreground block">
              نجم اليوم (الأعلى إنجازاً)
            </span>
            {topPerformerToday ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRiderClick?.(topPerformerToday.employeeId)}
                className="h-auto p-0 text-sm font-bold text-foreground truncate hover:text-primary transition-colors block text-start justify-start"
              >
                {topPerformerToday.employeeName}
              </Button>
            ) : (
              <span className="text-xs font-medium text-muted-foreground">بانتظار تسجيل أولى طلبات اليوم</span>
            )}
          </div>
        </div>
        {topPerformerToday && (
          <div className="text-end shrink-0">
            <span className="text-base font-black text-foreground font-mono">
              {topPerformerToday.totalOrders}
            </span>
            <span className="text-[10px] text-muted-foreground block">طلب اليوم</span>
          </div>
        )}
      </div>

      {/* 2. متصدر الترتيب العام للشهر */}
      <div data-summary-tone="primary" className="summary-tone-card bg-card p-3.5 shadow-card rounded-2xl border border-border/40 hover:border-border/80 transition-all flex items-center justify-between gap-3 group">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-muted-foreground block">
              متصدر ترتيب الشهر (#1)
            </span>
            {topPerformerMonth ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRiderClick?.(topPerformerMonth.employeeId)}
                className="h-auto p-0 text-sm font-bold text-foreground truncate hover:text-primary transition-colors block text-start justify-start"
              >
                {topPerformerMonth.employeeName}
              </Button>
            ) : (
              <span className="text-xs font-medium text-muted-foreground">لم يُحسم الترتيب بعد</span>
            )}
          </div>
        </div>
        {topPerformerMonth && (
          <div className="text-end shrink-0">
            <span className="text-base font-black text-foreground font-mono">
              {topPerformerMonth.totalOrders.toLocaleString('en-US')}
            </span>
            <span className="text-[10px] text-muted-foreground block">إجمالي طلبات</span>
          </div>
        )}
      </div>

      {/* 3. معدل نمو الأداء الشهري والأسبوعي */}
      <div data-summary-tone={monthGrowthIsPositive ? 'success' : 'destructive'} className="summary-tone-card bg-card p-3.5 shadow-card rounded-2xl border border-border/40 hover:border-border/80 transition-all flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${monthGrowthIsPositive ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
            {monthGrowthIsPositive ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-muted-foreground block">
              مسار النمو والزخم
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-sm font-black font-mono ${monthGrowthIsPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                {monthGrowthIsPositive ? '+' : ''}{(month?.growthPct ?? 0).toFixed(1)}%
              </span>
              <span className="text-[10px] text-muted-foreground">شهرياً</span>
              <span className="text-border">|</span>
              <span className={`text-xs font-bold font-mono ${weekGrowthIsPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                {weekGrowthIsPositive ? '+' : ''}{(week?.growthPct ?? 0).toFixed(1)}%
              </span>
              <span className="text-[10px] text-muted-foreground">أسبوعياً</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. الأسطول الميداني الفاعل */}
      <div data-summary-tone="info" className="summary-tone-card bg-card p-3.5 shadow-card rounded-2xl border border-border/40 hover:border-border/80 transition-all flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-muted-foreground block">
              الأسطول الميداني الفاعل
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-sm font-black text-foreground font-mono">
                {activeRiders}
              </span>
              <span className="text-xs text-muted-foreground">
                من أصل {activeEmployees} مندوب
              </span>
            </div>
          </div>
        </div>
        <div className="text-end shrink-0">
          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono">
            {fleetParticipationPct}% نشط
          </span>
        </div>
      </div>
    </div>
  );
}
