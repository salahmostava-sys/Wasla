import {
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ProgressFill } from '@shared/components/ui/progress-indicators';
import { monthPacing, pacingMonthKey } from '@modules/dashboard/lib/performanceEngine';

interface Props {
  readonly monthYear: string;
  readonly totalOrders: number;
  readonly totalTargetOrders: number;
  readonly dailyRunRate: number;
  readonly projectedOrders: number | null;
}

interface TimelineData {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  remainingOrders: number;
  requiredDailyRunRate: number;
  expectedOrdersToDate: number;
  paceGap: number;
  calendarProgressPct: number;
  targetProgressPct: number;
}

function calculatePacingTimeline(
  monthYear: string,
  totalOrders: number,
  totalTargetOrders: number,
): TimelineData {
  const now = new Date();
  const monthKey = pacingMonthKey(monthYear, now);
  const { totalDays, elapsedDays } = monthPacing(monthKey, now);
  const remainingDays = elapsedDays > 0 ? totalDays - elapsedDays : 0;
  const remainingOrders = Math.max(0, totalTargetOrders - totalOrders);

  const requiredDailyRunRate = remainingDays > 0 ? remainingOrders / remainingDays : 0;
  const expectedOrdersToDate = totalDays > 0 ? Math.round((totalTargetOrders / totalDays) * elapsedDays) : 0;
  const paceGap = totalOrders - expectedOrdersToDate;
  const calendarProgressPct = totalDays > 0 ? Math.round((elapsedDays / totalDays) * 100) : 100;
  const targetProgressPct = totalTargetOrders > 0
    ? Math.min(100, Math.round((totalOrders / totalTargetOrders) * 100))
    : 0;

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingOrders,
    requiredDailyRunRate,
    expectedOrdersToDate,
    paceGap,
    calendarProgressPct,
    targetProgressPct,
  };
}

interface PacingStateParams {
  totalTargetOrders: number;
  totalOrders: number;
  elapsedDays: number;
  remainingDays: number;
  paceGap: number;
  dailyRunRate: number;
  requiredDailyRunRate: number;
  t: TFunction;
}

function determinePacingState({
  totalTargetOrders,
  totalOrders,
  elapsedDays,
  remainingDays,
  paceGap,
  dailyRunRate,
  requiredDailyRunRate,
  t,
}: PacingStateParams) {
  if (totalTargetOrders <= 0) {
    return {
      label: t('dashPacingNoTarget'),
      variant: 'neutral',
      icon: Target,
      detail: t('dashPacingNoTargetDetail'),
    };
  }
  if (totalOrders >= totalTargetOrders) {
    return {
      label: t('dashPacingTargetMet'),
      variant: 'success',
      icon: CheckCircle2,
      detail: t('dashPacingTargetMetDetail', { pct: ((totalOrders / totalTargetOrders) * 100).toFixed(0) }),
    };
  }
  if (elapsedDays === 0) {
    return {
      label: t('dashPacingNotStarted'),
      variant: 'neutral',
      icon: Clock,
      detail: t('dashPacingNotStartedDetail', { target: totalTargetOrders.toLocaleString('en-US') }),
    };
  }
  if (remainingDays === 0) {
    return {
      label: t('dashPacingMonthEnded'),
      variant: 'neutral',
      icon: Clock,
      detail: t('dashPacingMonthEndedDetail', { done: totalOrders.toLocaleString('en-US'), target: totalTargetOrders.toLocaleString('en-US') }),
    };
  }
  if (paceGap >= 0) {
    return {
      label: t('dashPacingAhead', { gap: paceGap.toLocaleString('en-US') }),
      variant: 'ahead',
      icon: TrendingUp,
      detail: t('dashPacingAheadDetail', { current: dailyRunRate.toFixed(1), required: requiredDailyRunRate.toFixed(1) }),
    };
  }
  return {
    label: t('dashPacingBehind', { gap: paceGap.toLocaleString('en-US') }),
    variant: 'behind',
    icon: TrendingDown,
    detail: t('dashPacingBehindDetail', { required: requiredDailyRunRate.toFixed(1) }),
  };
}

export function DashboardTargetPacingCard({
  monthYear,
  totalOrders,
  totalTargetOrders,
  dailyRunRate,
  projectedOrders,
}: Props) {
  const { t } = useTranslation();
  const timeline = calculatePacingTimeline(monthYear, totalOrders, totalTargetOrders);
  const {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingOrders,
    requiredDailyRunRate,
    calendarProgressPct,
    targetProgressPct,
  } = timeline;

  const pacingState = determinePacingState({
    totalTargetOrders,
    totalOrders,
    elapsedDays,
    remainingDays,
    paceGap: timeline.paceGap,
    dailyRunRate,
    requiredDailyRunRate,
    t,
  });

  const StateIcon = pacingState.icon;
  const isAhead = pacingState.variant === 'ahead' || pacingState.variant === 'success';
  const isBehind = pacingState.variant === 'behind';

  return (
    <div className="bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className={`p-2 rounded-xl shrink-0 ${isAhead ? 'bg-success/10 text-success' : isBehind ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary'}`}>
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              {t('dashPacingTitle')}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {pacingState.detail}
            </p>
          </div>
        </div>

        {totalTargetOrders > 0 && (
          <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-xl self-start sm:self-center shrink-0 border font-mono ${
            isAhead
              ? 'bg-success/10 text-success border-success/20'
              : isBehind
                ? 'bg-warning/10 text-warning border-warning/20'
                : 'bg-muted text-muted-foreground border-border'
          }`}>
            <StateIcon size={14} />
            {pacingState.label}
          </span>
        )}
      </div>

      {/* Grid of 4 Key Pacing Signals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        {/* 1. المعدل اليومي المطلوب لتحقيق الهدف */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs mb-1">
            <span className="font-semibold text-foreground">{t('dashPacingRequiredRate')}</span>
            <Target size={13} className="text-primary" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {requiredDailyRunRate > 0 ? requiredDailyRunRate.toFixed(1) : '—'}
          </p>
          <span className="text-xs text-muted-foreground block mt-1 font-mono">
            {requiredDailyRunRate > 0
              ? t('dashPacingRemainingOverDays', { orders: remainingOrders.toLocaleString('en-US'), days: remainingDays })
              : t(elapsedDays === 0 ? 'dashPacingNotStarted' : 'dashPacingTargetMetOrMonthEnded')}
          </span>
        </div>

        {/* 2. المعدل اليومي الفعلي */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashPacingActualRate')}</span>
            {dailyRunRate >= requiredDailyRunRate && requiredDailyRunRate > 0 ? (
              <TrendingUp size={13} className="text-success" />
            ) : (
              <TrendingDown size={13} className="text-warning" />
            )}
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {dailyRunRate.toFixed(1)}
          </p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashPacingOrdersPerDayNow')}
          </span>
        </div>

        {/* 3. الطلبات المتبقية */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashPacingRemainingOrders')}</span>
            <Clock size={13} className="text-muted-foreground" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {remainingOrders.toLocaleString('en-US')}
          </p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashPacingOfTotalOrders', { total: totalTargetOrders.toLocaleString('en-US') })}
          </span>
        </div>

        {/* 4. الأيام المتبقية في الشهر */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashPacingRemainingDays')}</span>
            <Calendar size={13} className="text-muted-foreground" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {remainingDays}
          </p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashPacingDaysRemainingDetail', { elapsed: elapsedDays, total: totalDays })}
          </span>
        </div>
      </div>

      {/* Dual Progress Bars: Time Elapsed vs Target Achieved */}
      {totalTargetOrders > 0 && (
        <div className="pt-2 border-t border-border/30 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Target size={13} className="text-primary" />
                {t('dashPacingTargetProgress')}
              </span>
              <span className="font-bold text-foreground font-mono">
                {targetProgressPct}% ({totalOrders.toLocaleString('en-US')} / {totalTargetOrders.toLocaleString('en-US')})
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <ProgressFill value={targetProgressPct} className={`rounded-full ${isAhead ? 'bg-success' : 'bg-primary'}`} />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Calendar size={13} className="text-muted-foreground" />
                {t('dashPacingCalendarProgress')}
              </span>
              <span className="font-bold text-muted-foreground font-mono">
                {t('dashPacingCalendarProgressValue', { pct: calendarProgressPct, elapsed: elapsedDays, total: totalDays })}
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
              <ProgressFill value={calendarProgressPct} className="bg-muted-foreground/40 rounded-full" />
            </div>
          </div>

          {projectedOrders !== null && (
            <p className="text-xs text-muted-foreground pt-1 flex items-center gap-1.5">
              <span>{t('dashPacingProjectionLabel')}</span>
              <strong className="text-foreground font-mono">{t('dashOrdersCount', { count: projectedOrders.toLocaleString('en-US') })}</strong>
              <span>{t('dashPacingProjectionShare', { pct: ((projectedOrders / (totalTargetOrders || 1)) * 100).toFixed(0) })}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
