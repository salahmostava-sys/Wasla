/**
 * DashboardPerformanceOverviewTab — لوحة تحكم موحدة ونقية ذات استجابة فائقة
 */

import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  MapPin,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';

import type {
  PerformanceDashboardResponse,
} from '@services/performanceService';
import {
  buildFleetSummary,
  buildRiderProfiles,
  type RiderPerformanceProfile,
} from '@modules/dashboard/lib/performanceEngine';
import { EnrichedStatCard } from './EnrichedStatCard';
import { PerformanceDetailedTable } from './PerformanceDetailedTable';
import { DashboardWeeklyBestDaysCard } from './DashboardWeeklyBestDaysCard';
import { DashboardOperationalPulseBar } from './DashboardOperationalPulseBar';
import { DashboardPerformanceAlertsRadar } from './DashboardPerformanceAlertsRadar';
import { DashboardLeaderboardShowcase } from './DashboardLeaderboardShowcase';
import { DashboardTargetPacingCard } from './DashboardTargetPacingCard';
import { DashboardFleetCommitmentCard } from './DashboardFleetCommitmentCard';
import { DashboardAIInsightsBanner } from './DashboardAIInsightsBanner';
import { Skeleton } from '@shared/components/ui/skeleton';
import { ProgressBar, ProgressFill } from '@shared/components/ui/progress-indicators';
import { useTranslation } from 'react-i18next';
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

function AppCard(props: Readonly<{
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
    <div className="bg-card p-4 shadow-card rounded-lg border border-border/40 hover:border-border/80 transition-colors flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span
            className="text-xs font-bold px-2.5 py-1 rounded-lg"
            style={{ backgroundColor: brandColor, color: readablePlatformText(brandColor, textColor) }}
          >
            {appName}
          </span>
          <span className={`text-xs font-bold font-mono ${growthPct >= 0 ? 'text-success' : 'text-destructive'}`}>
            {growthSign}{growthPct.toFixed(1)}%
          </span>
        </div>
        <p className="text-xl font-semibold text-foreground font-mono">{orders.toLocaleString('en-US')}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {t('dashRidersAndTarget', { riders, target: targetOrders.toLocaleString('en-US') })}
        </p>
      </div>
      <div className="mt-3 pt-3 border-t border-border/30">
        <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
          <span>{t('dashTargetAchievement')}</span>
          <span className="font-bold text-foreground font-mono">{targetAchievementPct.toFixed(0)}%</span>
        </div>
        <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
          {/* Platform identity colour from apps.brand_color (DESIGN.md §2 categorical colour). */}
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

/**
 * Month-end projection appended to the target KPI subtitle, with an on-target /
 * at-risk marker. Uses a Lucide glyph in the semantic success/warning shades
 * (DESIGN.md §2) — emoji are banned by §8. `targetHit === null` means no target
 * is configured, so the projection carries no verdict and gets no marker.
 */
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
    <span className="inline-flex items-center gap-1 align-middle">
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

export function DashboardPerformanceOverviewTab(props: Readonly<{
  loading: boolean;
  dashboard: PerformanceDashboardResponse | null;
  onRiderClick?: (riderId: string) => void;
}>) {
  const { loading, dashboard, onRiderClick } = props;
  const { t, i18n } = useTranslation();

  // Compute Fleet summary & rider profiles
  const { fleetSummary, allProfiles } = useMemo(() => {
    if (!dashboard) {
      return {
        fleetSummary: null,
        allProfiles: [] as RiderPerformanceProfile[],
      };
    }

    const summary = buildFleetSummary(dashboard);

    const allEntries = [
      ...dashboard.rankings.topPerformers,
      ...dashboard.rankings.lowPerformers,
      ...dashboard.rankings.mostImproved,
      ...dashboard.rankings.mostDeclined,
    ];
    const seen = new Set<string>();
    const unique = allEntries.filter((e) => {
      if (seen.has(e.employeeId)) return false;
      seen.add(e.employeeId);
      return true;
    });
    const profiles = buildRiderProfiles(unique);

    return { fleetSummary: summary, allProfiles: profiles };
  }, [dashboard]);

  if (loading || !dashboard || !fleetSummary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={`pulse-${index}`} className="bg-card h-20 shadow-card rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={`stat-${index}`} className="bg-card h-32 shadow-card rounded-lg" />
          ))}
        </div>
        <Skeleton className="bg-card h-64 shadow-card rounded-lg" />
      </div>
    );
  }

  const { summary, distribution, ordersByApp, ordersByCity, targets, dailyTrend } = dashboard;

  return (
    <div className="space-y-6">
      {/* ── 1. Live Operational Pulse Highlights ─────────────────────────── */}
      <DashboardOperationalPulseBar
        summary={summary}
        comparison={dashboard.comparison}
        onRiderClick={onRiderClick}
      />

      {/* ── 2. Executive Stat Cards (6 Key Operational Signals) ─────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-3">
        <EnrichedStatCard
          label={t('dashTotalOrders')}
          value={summary.totalOrders.toLocaleString('en-US')}
          delta={fleetSummary.totalOrdersDelta}
          sub={t('dashCompletedOrders')}
          icon={Target}
          // No tier: a raw count is not a grade. It was pinned to "excellent", so the
          // card stayed green even beside a red month-over-month drop. Grading is the
          // target-attainment card's job.
        />

        <EnrichedStatCard
          label={t('dashTargetAttainment')}
          value={`${targets.targetAchievementPct.toFixed(0)}%`}
          sub={
            <>
              {t('dashTargetValue', { value: targets.totalTargetOrders.toLocaleString('en-US') })}
              {fleetSummary.projectedOrders !== null && (
                <ProjectedTargetNote
                  projectedOrders={fleetSummary.projectedOrders}
                  targetHit={fleetSummary.targetHitProjected}
                />
              )}
            </>
          }
          icon={Trophy}
          tier={targetTier(targets.targetAchievementPct)}
        />

        <EnrichedStatCard
          label={t('dashDailyOrderRate')}
          value={fleetSummary.dailyRunRate.toFixed(1)}
          delta={fleetSummary.dailyRunRateDelta}
          sub={t('dashPooledWorkDays', { count: dashboard.comparison.month.currentActiveDays || 0 })}
          icon={Activity}
        />

        <EnrichedStatCard
          label={t('dashActiveFieldFleet')}
          value={t('dashRidersCount', { count: summary.activeRiders })}
          sub={t('dashShareOfRegistered', {
            pct: summary.activeEmployees > 0 ? Math.round((summary.activeRiders / summary.activeEmployees) * 100) : 0,
            count: summary.activeEmployees,
          })}
          icon={Users}
          tier={summary.activeEmployees > 0 && (summary.activeRiders / summary.activeEmployees) >= 0.7 ? 'good' : 'average'}
        />

        <EnrichedStatCard
          label={t('dashRiderProductivity')}
          value={`${summary.avgOrdersPerRider.toFixed(1)}`}
          delta={fleetSummary.avgOrdersDelta}
          sub={t('dashOrdersPerActiveRider')}
          icon={TrendingUp}
          tier={summary.avgOrdersPerRider >= 100 ? 'excellent' : 'good'}
        />

        <EnrichedStatCard
          label={t('dashFleetQualityIndex')}
          value={`${fleetSummary.avgPerformanceScore}/100`}
          sub={t('dashQualityBreakdown', { excellent: distribution.excellent, weak: distribution.weak })}
          icon={Zap}
          tier={scoreTier(fleetSummary.avgPerformanceScore)}
        />
      </div>

      {/* ── 3. Target Pacing & Remaining Run-Rate ─────────────────────────── */}
      <DashboardTargetPacingCard
        monthYear={dashboard.monthYear}
        totalOrders={summary.totalOrders}
        totalTargetOrders={targets.totalTargetOrders}
        dailyRunRate={fleetSummary.dailyRunRate}
        projectedOrders={fleetSummary.projectedOrders}
      />

      {/* ── 4. Fleet Commitment & Working Riders Radar ────────────────────── */}
      <DashboardFleetCommitmentCard
        monthYear={dashboard.monthYear}
        riders={allProfiles}
        totalRegisteredEmployees={summary.activeEmployees}
        activeRidersCount={summary.activeRiders}
        onRiderClick={onRiderClick}
      />

      {/* ── 5. AI Operational Insights & Actionable Recommendations ───────── */}
      <DashboardAIInsightsBanner
        riders={allProfiles}
        fleetSummary={fleetSummary}
        onRiderClick={onRiderClick}
      />

      {/* ── 5. Operational Risk Alerts Radar (Declining / Inactive / Below Target) ── */}
      {dashboard.alerts && dashboard.alerts.length > 0 && (
        <DashboardPerformanceAlertsRadar
          alerts={dashboard.alerts}
          onRiderClick={onRiderClick}
        />
      )}

      {/* ── 6. Leaderboard Showcase (Top 3 Podium & Most Improved Movers) ── */}
      {(dashboard.rankings.topPerformers.length > 0 || dashboard.rankings.mostImproved.length > 0) && (
        <DashboardLeaderboardShowcase
          topPerformers={dashboard.rankings.topPerformers}
          mostImproved={dashboard.rankings.mostImproved}
          scoreByEmployeeId={new Map(allProfiles.map((profile) => [profile.employeeId, profile.performanceScore]))}
          onRiderClick={onRiderClick}
        />
      )}

      {/* ── 5. Multi-Month Trajectory (When Historical Data Exists) ──────── */}
      {dashboard.monthlyTrend && dashboard.monthlyTrend.length > 1 && (
        <div className="bg-card p-5 shadow-card rounded-lg border border-border/40">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">{t('dashMonthlyTrajectory')}</h3>
                <p className="text-xs text-muted-foreground">{t('dashMonthlyTrajectorySub')}</p>
              </div>
            </div>
            <span className="text-xs font-semibold text-muted-foreground font-mono">
              {t('dashMonthsRecorded', { count: dashboard.monthlyTrend.length })}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {dashboard.monthlyTrend.map((m) => (
              <div key={m.monthYear} className="p-3 rounded-xl bg-muted/20 border border-border/30 text-center">
                <span className="text-xs font-bold text-muted-foreground block font-mono">{m.monthYear}</span>
                <span className="text-base font-semibold text-foreground font-mono block mt-1">
                  {m.totalOrders.toLocaleString('en-US')}
                </span>
                <span className="text-xs text-muted-foreground block mt-0.5">
                  {t('dashMonthRidersOrders', { riders: m.activeRiders, avg: m.avgOrdersPerRider.toFixed(0) })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 6. Weekly Breakdown (W1-W5) & Best Days Analysis ─────────────── */}
      <DashboardWeeklyBestDaysCard dailyTrend={dailyTrend} />

      {/* ── 7. Platforms Grid & City / Distribution Performance ──────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr,0.8fr] gap-4">
        <div className="bg-card p-5 shadow-card rounded-lg border border-border/40">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-foreground">{t('dashPlatformsTitle')}</h3>
              <p className="text-xs text-muted-foreground mt-1">{t('dashPlatformsSub')}</p>
            </div>
            <span className="text-xs font-semibold text-muted-foreground">{t('dashPlatformsCount', { count: ordersByApp.length })}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ordersByApp.map((app) => (
              <AppCard key={app.appId} {...app} />
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {/* Team Distribution Card with ProgressBar */}
          <div className="bg-card p-5 shadow-card rounded-lg border border-border/40">
            <div>
              <h3 className="text-sm font-bold text-foreground">{t('dashTeamDistribution')}</h3>
              <p className="text-xs text-muted-foreground mt-1">{t('dashTeamDistributionSub')}</p>
            </div>
            <div className="space-y-4 mt-4">
              {[
                { key: 'excellent', label: t('dashTierExcellent'), value: distribution.excellent },
                { key: 'good', label: t('dashTierGood'), value: distribution.good },
                { key: 'average', label: t('dashTierAverage'), value: distribution.average },
                { key: 'weak', label: t('dashTierWeak'), value: distribution.weak },
              ].map((row) => {
                const total = distribution.excellent + distribution.good + distribution.average + distribution.weak;
                const pct = total > 0 ? Math.round((row.value / total) * 100) : 0;
                return (
                  <ProgressBar
                    key={row.key}
                    value={pct}
                    max={100}
                    label={t('dashTierRiderCount', { label: row.label, count: row.value })}
                    showLabel={true}
                  />
                );
              })}
            </div>
          </div>

          {/* Regional Distribution by City */}
          <div className="bg-card p-5 shadow-card rounded-lg border border-border/40">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-muted-foreground" />
                <h3 className="text-sm font-bold text-foreground">{t('dashCityDistribution')}</h3>
              </div>
              <span className="text-xs font-semibold text-muted-foreground">{t('dashCitiesCount', { count: ordersByCity.length })}</span>
            </div>
            {ordersByCity.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">{t('dashNoCityData')}</p>
            ) : (
              <div className="space-y-3">
                {ordersByCity.map((row) => {
                  const sharePct = summary.totalOrders > 0
                    ? Math.round((row.orders / summary.totalOrders) * 100)
                    : 0;
                  return (
                    <div key={row.city} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-foreground">{localizedCityLabel(row.city, i18n.language, row.city)}</span>
                        <div className="flex items-center gap-2 font-mono">
                          <span className="text-muted-foreground text-xs">({sharePct}%)</span>
                          <span className="font-bold text-foreground">{row.orders.toLocaleString('en-US')}</span>
                        </div>
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                        <ProgressFill value={sharePct} className="bg-primary rounded-full duration-300" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 8. Detailed Rider Performance Table ──────────────────────────── */}
      {allProfiles.length > 0 && (
        <PerformanceDetailedTable riders={allProfiles} onRiderClick={onRiderClick} />
      )}
    </div>
  );
}
