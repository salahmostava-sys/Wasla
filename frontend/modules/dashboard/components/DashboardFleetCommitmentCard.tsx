import { useState, useMemo } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Users,
  Clock,
  Activity,
  ArrowUpRight,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { RiderPerformanceProfile } from '@modules/dashboard/lib/performanceEngine';
import { Button } from '@shared/components/ui/button';
import { ProgressFill } from '@shared/components/ui/progress-indicators';

interface Props {
  readonly monthYear: string;
  readonly riders: RiderPerformanceProfile[];
  readonly totalRegisteredEmployees: number;
  readonly activeRidersCount: number;
  readonly onRiderClick?: (riderId: string) => void;
}

/**
 * The moderate tier's subtitle is a dynamic range ("5 - 8 days"), computed from
 * `elapsedDays` — not a fixed constant — so the trailing Arabic noun has to agree
 * with whichever number the range happens to end on, the same few/many/other
 * split `app/i18n/arabicCounts.ts` uses for the `tl()` literal system.
 */
function dayNounForCount(count: number): string {
  const n = Math.abs(Math.trunc(count));
  if (n <= 2) return 'يوم';
  const lastTwo = n % 100;
  if (lastTwo >= 3 && lastTwo <= 10) return 'أيام';
  if (lastTwo >= 11) return 'يوماً';
  return 'يوم';
}

type CommitmentTierKey = 'high' | 'moderate' | 'low';

interface CommitmentTierInfo {
  key: CommitmentTierKey;
  label: string;
  subLabel: string;
  colorClass: string;
  bgClass: string;
  badgeClass: string;
  barClass: string;
  icon: typeof CheckCircle2;
  riders: RiderPerformanceProfile[];
}

/** Commitment is a status (good / attention / weak), so it maps onto the role tokens. */
function utilizationTextClass(pct: number) {
  if (pct >= 75) return 'text-success';
  if (pct >= 55) return 'text-warning';
  return 'text-destructive';
}

export function DashboardFleetCommitmentCard({
  monthYear,
  riders,
  totalRegisteredEmployees,
  activeRidersCount,
  onRiderClick,
}: Props) {
  const { t } = useTranslation();
  const [selectedTier, setSelectedTier] = useState<CommitmentTierKey | null>(null);

  // Rider-days are summed across riders; only calendar days belong in this denominator.
  const { elapsedDays, totalDays } = useMemo(() => commitmentCalendar(monthYear), [monthYear]);

  // Aggregate fleet commitment stats
  const metrics = useMemo(() => {
    const aggregate = aggregateCommitment(riders, activeRidersCount, elapsedDays);
    const { workingRiders } = aggregate;
    const { highTier, moderateTier, lowTier, highMinDays, moderateMinDays } = classifyCommitment(
      workingRiders,
      elapsedDays,
    );

    const tiers: Record<CommitmentTierKey, CommitmentTierInfo> = {
      high: {
        key: 'high',
        label: t('dashCommitHighLabel'),
        subLabel: t('dashCommitHighSub', { days: highMinDays }),
        colorClass: 'text-success',
        bgClass: 'bg-success/10 border-success/20',
        badgeClass: 'bg-success/10 text-success border-success/20',
        barClass: 'bg-success',
        icon: CheckCircle2,
        riders: highTier,
      },
      moderate: {
        key: 'moderate',
        label: t('dashCommitModerateLabel'),
        subLabel:
          highMinDays > moderateMinDays
            ? t('dashCommitModerateSubRange', {
                min: moderateMinDays,
                max: highMinDays - 1,
                dayWord: dayNounForCount(highMinDays - 1),
              })
            : t('dashCommitModerateSub'),
        colorClass: 'text-warning',
        bgClass: 'bg-warning/10 border-warning/20',
        badgeClass: 'bg-warning/10 text-warning border-warning/20',
        barClass: 'bg-warning',
        icon: Activity,
        riders: moderateTier,
      },
      low: {
        key: 'low',
        label: t('dashCommitLowLabel'),
        subLabel: t('dashCommitLowSub', { days: moderateMinDays, dayWord: dayNounForCount(moderateMinDays) }),
        colorClass: 'text-destructive',
        bgClass: 'bg-destructive/10 border-destructive/20',
        badgeClass: 'bg-destructive/10 text-destructive border-destructive/20',
        barClass: 'bg-destructive',
        icon: AlertTriangle,
        riders: lowTier,
      },
    };

    return {
      ...aggregate,
      tiers,
      workingRidersCount: workingRiders.length,
    };
  }, [riders, activeRidersCount, elapsedDays, t]);

  const activeTierData = selectedTier ? metrics.tiers[selectedTier] : null;

  return (
    <div className="bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              {t('dashCommitTitle')}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('dashCommitSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-xl border bg-muted/40 text-foreground font-mono">
            <CalendarCheck size={13} className="text-primary" />
            {t('dashDaysElapsedOf', { elapsed: elapsedDays, total: totalDays })}
          </span>
        </div>
      </div>

      {/* 4 Core Commitment Indicators */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* 1. متوسط التواجد اليومي في الشارع */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs mb-1">
            <span className="font-semibold text-foreground">{t('dashAvgDailyOnRoad')}</span>
            <Activity size={13} className="text-primary" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {metrics.avgDailyRidersOnRoad > 0 ? metrics.avgDailyRidersOnRoad : '—'}
          </p>
          <span className="text-xs text-muted-foreground block mt-1 font-mono">
            {t('dashRidersPerDayInField')}
          </span>
        </div>

        {/* 2. معدل التزام واستقرار الأسطول */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashFleetCommitRate')}</span>
            <CalendarCheck size={13} className="text-primary" />
          </div>
          <p className={`text-lg font-semibold font-mono ${utilizationTextClass(metrics.fleetUtilizationPct)}`}>
            {metrics.fleetUtilizationPct}%
          </p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashFleetDailyAttendanceShare')}
          </span>
        </div>

        {/* 3. المناديب الفعليون في الشهر */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashActiveRidersActual')}</span>
            <Users size={13} className="text-muted-foreground" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">
            {metrics.effectiveWorkingCount}
          </p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashOfRegisteredEmployees', { count: totalRegisteredEmployees })}
          </span>
        </div>

        {/* 4. متوسط أيام العمل للمندوب */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground mb-1">
            <span>{t('dashAvgWorkDays')}</span>
            <Clock size={13} className="text-muted-foreground" />
          </div>
          <p className="text-lg font-semibold text-foreground font-mono">{metrics.avgDaysPerRider}</p>
          <span className="text-xs text-muted-foreground block mt-1">
            {t('dashDaysOfElapsed', { elapsed: elapsedDays })}
          </span>
        </div>
      </div>

      {/* Commitment Tiers Breakdown */}
      <div className="space-y-2 pt-2 border-t border-border/30">
        <div className="flex items-center justify-between text-xs">
          <span className="text-sm font-bold text-foreground">
            {t('dashCommitDistribution')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('dashCommitDistributionHint')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(Object.keys(metrics.tiers) as CommitmentTierKey[]).map((key) => {
            const tier = metrics.tiers[key];
            const count = tier.riders.length;
            const pct =
              metrics.workingRidersCount > 0
                ? Math.round((count / metrics.workingRidersCount) * 100)
                : 0;
            const isSelected = selectedTier === key;
            const Icon = tier.icon;

            return (
              <Button
                key={key}
                variant="ghost"
                onClick={() => setSelectedTier(isSelected ? null : key)}
                className={`p-3 rounded-xl border text-start flex flex-col justify-between items-stretch transition-colors h-auto ${
                  isSelected
                    ? `${tier.bgClass} ring-2 ring-primary/40`
                    : 'bg-muted/20 border-border/40 hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2 w-full">
                  <div className="flex items-center gap-1.5">
                    <Icon size={14} className={tier.colorClass} />
                    <span className="text-sm font-bold text-foreground">{tier.label}</span>
                  </div>
                  <span className="text-xs font-semibold font-mono text-foreground">
                    {count} ({pct}%)
                  </span>
                </div>

                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden mb-1.5">
                  <ProgressFill value={pct} className={`rounded-full ${tier.barClass}`} />
                </div>

                <div className="flex items-center justify-between text-xs font-normal text-muted-foreground w-full">
                  <span>{tier.subLabel}</span>
                  {isSelected ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </div>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Expandable Tier Rider List */}
      {activeTierData && (
        <div className="mt-3 p-3.5 rounded-xl bg-muted/30 border border-border/50 space-y-3">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border font-mono ${activeTierData.badgeClass}`}
              >
                {t('dashTierRiderCount', { label: activeTierData.label, count: activeTierData.riders.length })}
              </span>
              <span className="text-xs text-muted-foreground">{activeTierData.subLabel}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedTier(null)}
              className="h-7 px-2 text-muted-foreground hover:text-foreground"
            >
              {t('dashCloseList')}
            </Button>
          </div>

          {activeTierData.riders.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-2">
              {t('dashNoRidersInTier')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto pe-1">
              {activeTierData.riders.map((rider) => {
                const ratioPct =
                  elapsedDays > 0 ? Math.round((rider.activeDays / elapsedDays) * 100) : 0;

                return (
                  <div
                    key={rider.employeeId}
                    className="p-2.5 rounded-lg bg-card border border-border/40 flex items-center justify-between gap-2 hover:border-border transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <Button
                        variant="ghost"
                        onClick={() => onRiderClick?.(rider.employeeId)}
                        className="h-auto p-0 text-sm font-bold text-foreground hover:text-primary truncate block text-start justify-start w-full"
                      >
                        {rider.employeeName}
                      </Button>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5 font-mono">
                        <span>
                          {t('dashRiderWorkDays', { days: rider.activeDays, pct: ratioPct })}
                        </span>
                        <span aria-hidden>•</span>
                        <span>{t('dashOrdersCount', { count: rider.totalOrders })}</span>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRiderClick?.(rider.employeeId)}
                      className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-primary"
                      title={t('dashOpenRiderCard')}
                      aria-label={t('dashOpenRiderCard')}
                    >
                      <ArrowUpRight size={14} className="rtl:-scale-x-100" aria-hidden />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Operational Analytical Note */}
      <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 flex items-start gap-2.5 text-sm text-muted-foreground">
        <Info size={16} className="text-primary shrink-0 mt-0.5" />
        <div>
          <strong className="text-foreground block mb-0.5">{t('dashCoverageInsightTitle')}</strong>
          <span>
            {metrics.avgDailyRidersOnRoad < metrics.effectiveWorkingCount * 0.75
              ? t('dashCoverageInsightIrregular', {
                  onRoad: metrics.avgDailyRidersOnRoad,
                  pct: metrics.fleetUtilizationPct,
                  active: metrics.effectiveWorkingCount,
                })
              : t('dashCoverageInsightStrong', {
                  pct: metrics.fleetUtilizationPct,
                  onRoad: metrics.avgDailyRidersOnRoad,
                })}
          </span>
        </div>
      </div>
    </div>
  );
}

function commitmentMonth(monthYear: string) {
  const parts = monthYear ? monthYear.split('-') : [];
  return {
    year: parts.length === 2 ? Number.parseInt(parts[0], 10) : new Date().getFullYear(),
    month: parts.length === 2 ? Number.parseInt(parts[1], 10) : new Date().getMonth() + 1,
  };
}

function commitmentCalendar(monthYear: string) {
  const { year, month } = commitmentMonth(monthYear);
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;

  const daysInMonth = new Date(year, month, 0).getDate();
  const calendarElapsed = isCurrentMonth
    ? Math.min(daysInMonth, Math.max(1, now.getDate()))
    : daysInMonth;

  return {
    elapsedDays: calendarElapsed,
    totalDays: daysInMonth,
  };
}

function riderCommitmentTier(
  rider: RiderPerformanceProfile,
  elapsedDays: number,
): CommitmentTierKey {
  const ratio = elapsedDays > 0 ? rider.activeDays / elapsedDays : 0;
  if (ratio >= 0.75) return 'high';
  if (ratio >= 0.4) return 'moderate';
  return 'low';
}

function classifyCommitment(workingRiders: RiderPerformanceProfile[], elapsedDays: number) {
  // Classification into 3 commitment tiers
  const highTier: RiderPerformanceProfile[] = [];
  const moderateTier: RiderPerformanceProfile[] = [];
  const lowTier: RiderPerformanceProfile[] = [];
  const tierRiders = { high: highTier, moderate: moderateTier, low: lowTier };
  const highMinDays = Math.ceil(elapsedDays * 0.75);
  const moderateMinDays = Math.ceil(elapsedDays * 0.4);

  for (const rider of workingRiders) {
    const tier = riderCommitmentTier(rider, elapsedDays);
    tierRiders[tier].push(rider);
  }

  // Sort riders within each tier by activeDays descending
  highTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);
  moderateTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);
  lowTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);

  return { highTier, moderateTier, lowTier, highMinDays, moderateMinDays };
}

function aggregateCommitment(
  riders: RiderPerformanceProfile[],
  activeRidersCount: number,
  elapsedDays: number,
) {
  const workingRiders = riders.filter((r) => r.totalOrders > 0 || r.activeDays > 0);
  const effectiveWorkingCount = activeRidersCount > 0 ? activeRidersCount : workingRiders.length;

  // Total rider-days attended across all profiles
  const totalRiderDays = workingRiders.reduce((sum, r) => sum + r.activeDays, 0);

  // Average riders out on the road delivering on any given day
  const avgDailyRidersOnRoad =
    elapsedDays > 0 ? Number((totalRiderDays / elapsedDays).toFixed(1)) : 0;

  // Fleet utilization rate (% of working riders present on an average day)
  const fleetUtilizationPct =
    effectiveWorkingCount > 0
      ? Math.min(100, Math.round((avgDailyRidersOnRoad / effectiveWorkingCount) * 100))
      : 0;

  // Average working days per rider so far
  const avgDaysPerRider =
    workingRiders.length > 0 ? Number((totalRiderDays / workingRiders.length).toFixed(1)) : 0;

  return {
    workingRiders,
    effectiveWorkingCount,
    totalRiderDays,
    avgDailyRidersOnRoad,
    fleetUtilizationPct,
    avgDaysPerRider,
  };
}
