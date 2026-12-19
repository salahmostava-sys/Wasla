import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { PerformanceDashboardResponse } from '@services/performanceService';
import {
  buildFleetSummary,
  monthPacing,
  pacingMonthKey,
  type FleetPerformanceSummary,
} from '@modules/dashboard/lib/performanceEngine';
import { EnrichedStatCard } from './EnrichedStatCard';
import { DashboardPerformanceAlertsRadar } from './DashboardPerformanceAlertsRadar';
import { Skeleton } from '@shared/components/ui/skeleton';
import { ProgressFill } from '@shared/components/ui/progress-indicators';
import { localizedCityLabel } from '@modules/employees/lib/employeeCity';
import { readablePlatformText } from '@shared/lib/colorContrast';

function targetTier(pct: number): 'excellent' | 'good' | 'average' {
  if (pct >= 100) return 'excellent';
  if (pct >= 70) return 'good';
  return 'average';
}

function scoreTier(score: number): 'good' | 'average' | 'weak' {
  if (score >= 70) return 'good';
  if (score >= 50) return 'average';
  return 'weak';
}

function computeTargetPacing(monthYear: string, totalOrders: number, totalTargetOrders: number) {
  const now = new Date();
  const { totalDays, elapsedDays } = monthPacing(pacingMonthKey(monthYear, now), now);
  const remainingDays = elapsedDays > 0 ? totalDays - elapsedDays : 0;
  const remainingOrders = Math.max(0, totalTargetOrders - totalOrders);
  const requiredDailyRate = remainingDays > 0 ? remainingOrders / remainingDays : 0;
  const progressPct = totalTargetOrders > 0
    ? Math.min(100, Math.round((totalOrders / totalTargetOrders) * 100))
    : 0;

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingOrders,
    requiredDailyRate,
    progressPct,
  };
}

function ProjectedTargetNote(props: Readonly<{
  projectedOrders: number;
  targetHit: boolean | null;
}>) {
  const { projectedOrders, targetHit } = props;
  const { t } = useTranslation();
  const text = t('dashProjected', { value: projectedOrders.toLocaleString('en-US') });

  if (targetHit === null) return <span>{text}</span>;

  const Icon = targetHit ? CheckCircle2 : AlertTriangle;
  return (
    <span className="ms-1 inline-flex items-center gap-1 align-middle">
      <span>{text}</span>
      <Icon
        size={12}
        role="img"
        aria-label={targetHit ? t('dashProjectedHit') : t('dashProjectedMiss')}
        className="shrink-0"
        style={{ color: targetHit ? 'var(--ds-success)' : 'var(--ds-warning)' }}
      />
    </span>
  );
}

function formatPacingStatus(
  params: Readonly<{
    totalOrders: number;
    totalTargetOrders: number;
    pacing: ReturnType<typeof computeTargetPacing>;
    t: ReturnType<typeof useTranslation>['t'];
  }>,
): string {
  const { totalOrders, totalTargetOrders, pacing, t } = params;
  if (totalOrders >= totalTargetOrders) return t('dashPacingTargetMet');
  if (pacing.elapsedDays === 0) return t('dashPacingNotStarted');
  if (pacing.remainingDays === 0) return t('dashPacingMonthEnded');
  return t('dashPacingRequiredCompact', {
    rate: pacing.requiredDailyRate.toFixed(1),
    days: pacing.remainingDays,
  });
}

function TargetValueNote(props: Readonly<{
  totalTargetOrders: number;
  fleetSummary: FleetPerformanceSummary;
}>) {
  const { totalTargetOrders, fleetSummary } = props;
  const { t } = useTranslation();
  return (
    <>
      {t('dashTargetValue', { value: totalTargetOrders.toLocaleString('en-US') })}
      {fleetSummary.projectedOrders !== null && (
        <ProjectedTargetNote
          projectedOrders={fleetSummary.projectedOrders}
          targetHit={fleetSummary.targetHitProjected}
        />
      )}
    </>
  );
}

function TargetPacingFooter(props: Readonly<{
  monthYear: string;
  totalOrders: number;
  totalTargetOrders: number;
  targetAchievementPct: number;
}>) {
  const { monthYear, totalOrders, totalTargetOrders, targetAchievementPct } = props;
  const { t } = useTranslation();
  const pacing = computeTargetPacing(monthYear, totalOrders, totalTargetOrders);
  const pacingStatus = formatPacingStatus({ totalOrders, totalTargetOrders, pacing, t });

  return (
    <div className="space-y-1.5">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-background/70">
        <ProgressFill
          value={pacing.progressPct}
          className={`rounded-full ${targetAchievementPct >= 100 ? 'bg-success' : 'bg-primary'}`}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        <span>{pacingStatus}</span>
        <span className="font-mono">
          {t('dashDaysElapsedOf', { elapsed: pacing.elapsedDays, total: pacing.totalDays })}
        </span>
      </div>
    </div>
  );
}

function TargetPacingStatCard(props: Readonly<{
  monthYear: string;
  totalOrders: number;
  totalTargetOrders: number;
  targetAchievementPct: number;
  fleetSummary: FleetPerformanceSummary;
}>) {
  const { monthYear, totalOrders, totalTargetOrders, targetAchievementPct, fleetSummary } = props;
  const { t } = useTranslation();

  const hasTarget = totalTargetOrders > 0;
  if (!hasTarget) {
    return (
      <EnrichedStatCard
        label={t('dashTargetAttainment')}
        value="—"
        tier={null}
        sub={t('dashPacingNoTarget')}
      />
    );
  }

  return (
    <EnrichedStatCard
      label={t('dashTargetAttainment')}
      value={`${targetAchievementPct.toFixed(0)}%`}
      tier={targetTier(targetAchievementPct)}
      sub={<TargetValueNote totalTargetOrders={totalTargetOrders} fleetSummary={fleetSummary} />}
      footer={(
        <TargetPacingFooter
          monthYear={monthYear}
          totalOrders={totalOrders}
          totalTargetOrders={totalTargetOrders}
          targetAchievementPct={targetAchievementPct}
        />
      )}
    />
  );
}

function PlatformMetricRow(props: Readonly<{
  appName: string;
  orders: number;
  riders: number;
  targetOrders: number;
  targetAchievementPct: number;
  growthPct: number;
  brandColor: string;
  textColor: string;
}>) {
  const { appName, orders, riders, targetOrders, targetAchievementPct, growthPct, brandColor, textColor } = props;
  const { t } = useTranslation();
  const growthSign = growthPct >= 0 ? '+' : '';
  const progressVal = Math.min(Math.round(targetAchievementPct), 100);

  return (
    <div className="flex flex-col justify-between rounded-xl border border-border/60 bg-muted/20 p-3.5 transition-colors hover:border-border">
      <div>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span
            className="rounded-md px-2.5 py-0.5 text-xs font-bold"
            style={{ backgroundColor: brandColor, color: readablePlatformText(brandColor, textColor) }}
          >
            {appName}
          </span>
          <span className={`font-mono text-xs font-bold ${growthPct >= 0 ? 'text-success' : 'text-destructive'}`} dir="ltr">
            {growthSign}{growthPct.toFixed(1)}%
          </span>
        </div>
        <p className="kpi-value text-xl leading-none text-foreground">{orders.toLocaleString('en-US')}</p>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {t('dashRidersAndTarget', { riders, target: targetOrders.toLocaleString('en-US') })}
        </p>
      </div>
      <div className="mt-3 border-t border-border/40 pt-2.5">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <span>{t('dashTargetAchievement')}</span>
          <span className="font-mono font-bold text-foreground">{targetAchievementPct.toFixed(0)}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <ProgressFill
            value={progressVal}
            className="rounded-full"
            style={{ backgroundColor: brandColor || 'hsl(var(--primary))' }}
          />
        </div>
      </div>
    </div>
  );
}

function CityDistributionCard(props: Readonly<{
  ordersByCity: PerformanceDashboardResponse['ordersByCity'];
  totalOrders: number;
}>) {
  const { ordersByCity, totalOrders } = props;
  const { t, i18n } = useTranslation();

  return (
    <section className="ds-section flex flex-col p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-muted-foreground" aria-hidden />
          <h2 className="text-sm font-bold text-foreground">{t('dashCityDistribution')}</h2>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          {t('dashCitiesCount', { count: ordersByCity.length })}
        </span>
      </div>
      {ordersByCity.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('dashNoCityData')}</p>
      ) : (
        <div className="space-y-3.5">
          {ordersByCity.map((row) => {
            const sharePct = totalOrders > 0 ? Math.round((row.orders / totalOrders) * 100) : 0;
            return (
              <div key={row.city} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-foreground">
                    {localizedCityLabel(row.city, i18n.language, row.city)}
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-xs text-muted-foreground">({sharePct}%)</span>
                    <span className="font-bold text-foreground">{row.orders.toLocaleString('en-US')}</span>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <ProgressFill value={sharePct} className="rounded-full bg-primary" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={`kpi-${index}`} className="h-32 rounded-xl bg-card shadow-card" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Skeleton className="h-64 rounded-xl bg-card shadow-card" />
        <Skeleton className="h-64 rounded-xl bg-card shadow-card" />
      </div>
    </div>
  );
}

export function DashboardPerformanceOverviewTab(props: Readonly<{
  loading: boolean;
  dashboard: PerformanceDashboardResponse | null;
  onRiderClick?: (riderId: string) => void;
}>) {
  const { loading, dashboard, onRiderClick } = props;

  const fleetSummary = useMemo(
    () => (dashboard ? buildFleetSummary(dashboard) : null),
    [dashboard],
  );

  if (loading || !dashboard || !fleetSummary) {
    return <OverviewSkeleton />;
  }

  return (
    <div className="space-y-5">
      <OverviewKpiGrid dashboard={dashboard} fleetSummary={fleetSummary} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        <PlatformsSection ordersByApp={dashboard.ordersByApp} />
        <CityDistributionCard ordersByCity={dashboard.ordersByCity} totalOrders={dashboard.summary.totalOrders} />
      </div>

      <OverviewAlerts alerts={dashboard.alerts} onRiderClick={onRiderClick} />
    </div>
  );
}

function activeFleetShare(summary: PerformanceDashboardResponse['summary']) {
  if (summary.activeEmployees > 0) {
    const ratio = summary.activeRiders / summary.activeEmployees;
    return { pct: Math.round(ratio * 100), tier: ratio >= 0.7 ? 'good' as const : 'average' as const };
  }
  return { pct: 0, tier: 'average' as const };
}

function OverviewKpiGrid(props: Readonly<{
  dashboard: PerformanceDashboardResponse;
  fleetSummary: FleetPerformanceSummary;
}>) {
  const { dashboard, fleetSummary } = props;
  const { t } = useTranslation();
  const { summary, targets } = dashboard;
  const activeShare = activeFleetShare(summary);

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      <EnrichedStatCard
        label={t('dashTotalOrders')}
        value={summary.totalOrders.toLocaleString('en-US')}
        delta={fleetSummary.totalOrdersDelta}
        sub={t('dashDailyRateCompact', { rate: fleetSummary.dailyRunRate.toFixed(1) })}
      />

      <TargetPacingStatCard
        monthYear={dashboard.monthYear}
        totalOrders={summary.totalOrders}
        totalTargetOrders={targets.totalTargetOrders}
        targetAchievementPct={targets.targetAchievementPct}
        fleetSummary={fleetSummary}
      />

      <EnrichedStatCard
        label={t('dashActiveFieldFleet')}
        value={t('dashRidersCount', { count: summary.activeRiders })}
        sub={t('dashShareOfRegistered', {
          pct: activeShare.pct,
          count: summary.activeEmployees,
        })}
        tier={activeShare.tier}
      />

      <EnrichedStatCard
        label={t('dashRiderProductivity')}
        value={summary.avgOrdersPerRider.toFixed(1)}
        delta={fleetSummary.avgOrdersDelta}
        sub={t('dashProductivityWithScore', { score: fleetSummary.avgPerformanceScore })}
        tier={scoreTier(fleetSummary.avgPerformanceScore)}
      />
    </div>
  );
}

function PlatformsSection({ ordersByApp }: Readonly<{ ordersByApp: PerformanceDashboardResponse['ordersByApp'] }>) {
  const { t } = useTranslation();
  return (
    <section className="ds-section p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">{t('dashPlatformsTitle')}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('dashPlatformsSub')}</p>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          {t('dashPlatformsCount', { count: ordersByApp.length })}
        </span>
      </div>
      {ordersByApp.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('dashNoPlatformsData')}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {ordersByApp.map((app) => (
            <PlatformMetricRow key={app.appId} {...app} />
          ))}
        </div>
      )}
    </section>
  );
}

function OverviewAlerts(props: Readonly<{
  alerts: PerformanceDashboardResponse['alerts'];
  onRiderClick?: (riderId: string) => void;
}>) {
  const { alerts, onRiderClick } = props;
  if (!alerts || alerts.length === 0) return null;
  return <DashboardPerformanceAlertsRadar alerts={alerts} onRiderClick={onRiderClick} />;
}
