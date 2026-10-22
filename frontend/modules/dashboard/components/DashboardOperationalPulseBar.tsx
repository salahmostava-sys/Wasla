import { Award, Flame, TrendingUp, TrendingDown, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PerformanceDashboardResponse } from '@services/performanceService';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly summary: PerformanceDashboardResponse['summary'];
  readonly comparison: PerformanceDashboardResponse['comparison'];
  readonly onRiderClick?: (riderId: string) => void;
}

/**
 * Four pulse tiles. Colour follows meaning, not position (DESIGN.md §2/§8): the
 * three informational tiles share the primary tone, and only the growth tile —
 * which reports a positive or negative delta — switches to success / destructive.
 */
export function DashboardOperationalPulseBar({ summary, comparison, onRiderClick }: Props) {
  const { t } = useTranslation();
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
      <div data-summary-tone="primary" className="summary-tone-card bg-card p-3.5 shadow-card rounded-lg border border-border/40 hover:border-border/80 transition-colors flex items-center justify-between gap-3 group">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-muted-foreground block">
              {t('dashPulseStarToday')}
            </span>
            {topPerformerToday ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRiderClick?.(topPerformerToday.employeeId)}
                // A Button is inline-flex and sizes to its content, so `truncate` on it never
                // engaged: long names ran over the order count. Cap the button at its column
                // and truncate the text inside it instead.
                className="h-auto max-w-full p-0 text-sm font-bold text-foreground hover:text-primary transition-colors text-start justify-start"
                title={topPerformerToday.employeeName}
              >
                <span className="block min-w-0 truncate">{topPerformerToday.employeeName}</span>
              </Button>
            ) : (
              <span className="text-sm font-medium text-muted-foreground">{t('dashPulseAwaitingToday')}</span>
            )}
          </div>
        </div>
        {topPerformerToday && (
          <div className="text-end shrink-0">
            <span className="text-base font-black text-foreground font-mono">
              {topPerformerToday.totalOrders}
            </span>
            <span className="text-xs text-muted-foreground block">{t('dashPulseOrdersToday')}</span>
          </div>
        )}
      </div>

      {/* 2. متصدر الترتيب العام للشهر */}
      <div data-summary-tone="primary" className="summary-tone-card bg-card p-3.5 shadow-card rounded-lg border border-border/40 hover:border-border/80 transition-colors flex items-center justify-between gap-3 group">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-muted-foreground block">
              {t('dashPulseMonthLeader')}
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
              <span className="text-sm font-medium text-muted-foreground">{t('dashPulseRankPending')}</span>
            )}
          </div>
        </div>
        {topPerformerMonth && (
          <div className="text-end shrink-0">
            <span className="text-base font-black text-foreground font-mono">
              {topPerformerMonth.totalOrders.toLocaleString('en-US')}
            </span>
            <span className="text-xs text-muted-foreground block">{t('dashPulseTotalOrders')}</span>
          </div>
        )}
      </div>

      {/* 3. معدل نمو الأداء الشهري والأسبوعي */}
      <div data-summary-tone={monthGrowthIsPositive ? 'success' : 'destructive'} className="summary-tone-card bg-card p-3.5 shadow-card rounded-lg border border-border/40 hover:border-border/80 transition-colors flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${monthGrowthIsPositive ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>
            {monthGrowthIsPositive ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-muted-foreground block">
              {t('dashPulseGrowthMomentum')}
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-sm font-black font-mono ${monthGrowthIsPositive ? 'text-success' : 'text-destructive'}`}>
                {monthGrowthIsPositive ? '+' : ''}{(month?.growthPct ?? 0).toFixed(1)}%
              </span>
              <span className="text-xs text-muted-foreground">{t('dashPulseMonthly')}</span>
              <span className="text-border" aria-hidden>|</span>
              <span className={`text-xs font-bold font-mono ${weekGrowthIsPositive ? 'text-success' : 'text-destructive'}`}>
                {weekGrowthIsPositive ? '+' : ''}{(week?.growthPct ?? 0).toFixed(1)}%
              </span>
              <span className="text-xs text-muted-foreground">{t('dashPulseWeekly')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. الأسطول الميداني الفاعل */}
      <div data-summary-tone="primary" className="summary-tone-card bg-card p-3.5 shadow-card rounded-lg border border-border/40 hover:border-border/80 transition-colors flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-muted-foreground block">
              {t('dashPulseActiveFleet')}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-sm font-black text-foreground font-mono">
                {activeRiders}
              </span>
              <span className="text-xs text-muted-foreground">
                {t('dashPulseOfRiders', { count: activeEmployees })}
              </span>
            </div>
          </div>
        </div>
        <div className="text-end shrink-0">
          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-primary/10 text-primary font-mono">
            {t('dashPulseActivePct', { pct: fleetParticipationPct })}
          </span>
        </div>
      </div>
    </div>
  );
}
