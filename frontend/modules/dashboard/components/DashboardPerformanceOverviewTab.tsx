/**
 * DashboardPerformanceOverviewTab — لوحة تحكم موحدة ونقية ذات استجابة فائقة
 */

import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Target,
  Trophy,
  Zap,
  Sparkles,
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
import { Skeleton } from '@shared/components/ui/skeleton';
import { BentoGrid, BentoCard } from '@shared/components/ui/bento-grid';
import { Marquee } from '@shared/components/ui/marquee';
import { ProgressBar } from '@shared/components/ui/progress-indicators';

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
  const growthSign = growthPct >= 0 ? '+' : '';
  return (
    <div className="bg-card p-4 shadow-card rounded-2xl border border-border/40 hover:border-border/80 transition-colors">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span
          className="text-xs font-bold px-2.5 py-1 rounded-lg"
          style={{ backgroundColor: brandColor, color: textColor }}
        >
          {appName}
        </span>
        <span className={`text-xs font-bold ${growthPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
          {growthSign}{growthPct.toFixed(1)}%
        </span>
      </div>
      <p className="text-2xl font-black text-foreground">{orders.toLocaleString('en-US')}</p>
      <p className="text-[11px] text-muted-foreground mt-1">
        {riders} مندوب • الهدف {targetOrders.toLocaleString('en-US')} • {targetAchievementPct.toFixed(0)}%
      </p>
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
  const text = ` • متوقع: ${projectedOrders.toLocaleString('en-US')}`;

  if (targetHit === null) return <span>{text}</span>;

  const Icon = targetHit ? CheckCircle2 : AlertTriangle;
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <span>{text}</span>
      <Icon
        size={12}
        role="img"
        aria-label={targetHit ? 'متوقع تحقيق الهدف' : 'متوقع عدم تحقيق الهدف'}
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="bg-card h-32 shadow-card rounded-2xl" />
        ))}
      </div>
    );
  }

  const { summary, distribution, ordersByApp, ordersByCity, targets, dailyTrend } = dashboard;

  return (
    <div className="space-y-6">
      {/* ── 0. Live Fleet Announcement Ticker (Marquee) ───────────────────── */}
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-2 shadow-xs">
        <Marquee speed={22} pauseOnHover={true}>
          <div className="flex items-center gap-8 text-xs font-bold text-primary">
            <span className="flex items-center gap-1.5"><Sparkles size={14} /> أداء الأسطول النشط اليوم</span>
            <span>• إجمالي الطلبات المكتملة: {summary.totalOrders.toLocaleString('en-US')} طلب</span>
            <span>• متوسط التقييم العام: {fleetSummary.avgPerformanceScore}/100</span>
            <span>• نسبة تحقيق الهدف: {targets.targetAchievementPct.toFixed(0)}%</span>
            <span>• المناديب المتميزين: {distribution.excellent} مندوب</span>
          </div>
        </Marquee>
      </div>

      {/* ── 1. Executive Bento Grid Layout ───────────────────────────────── */}
      <BentoGrid cols={4} className="auto-rows-[auto]">
        <BentoCard colSpan={1} className="p-4">
          <EnrichedStatCard
            label="إجمالي الطلبات"
            value={summary.totalOrders.toLocaleString('en-US')}
            sub="طلبات مكتملة"
            icon={Target}
            tier="excellent"
          />
        </BentoCard>

        <BentoCard colSpan={1} className="p-4">
          <EnrichedStatCard
            label="تحقيق الهدف"
            value={`${targets.targetAchievementPct.toFixed(0)}%`}
            sub={
              <>
                {`الهدف: ${targets.totalTargetOrders.toLocaleString('en-US')} طلب`}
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
        </BentoCard>

        <BentoCard colSpan={1} className="p-4">
          <EnrichedStatCard
            label="المتوسط اليومي للطلبات"
            value={fleetSummary.dailyRunRate.toFixed(1)}
            delta={fleetSummary.dailyRunRateDelta}
            sub={`${dashboard.comparison.month.currentActiveDays || 0} إجمالي أيام العمل`}
            icon={Activity}
          />
        </BentoCard>

        <BentoCard colSpan={1} className="p-4">
          <EnrichedStatCard
            label="متوسط التقييم"
            value={`${fleetSummary.avgPerformanceScore}/100`}
            sub={`${distribution.excellent} ممتاز • ${distribution.weak} ضعيف`}
            icon={Zap}
            tier={scoreTier(fleetSummary.avgPerformanceScore)}
          />
        </BentoCard>
      </BentoGrid>

      {/* ── 2. Weekly Breakdown (W1-W5) & Best Days Analysis ─────────────── */}
      <DashboardWeeklyBestDaysCard dailyTrend={dailyTrend} />

      {/* ── 3. Platforms Grid & City / Distribution Performance ──────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr,0.8fr] gap-4">
        <div className="bg-card p-5 shadow-card rounded-2xl border border-border/40">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-foreground">أداء المنصات</h3>
              <p className="text-[11px] text-muted-foreground mt-1">طلبات الشهر مع نسبة التغيّر والهدف</p>
            </div>
            <span className="text-xs font-semibold text-muted-foreground">{ordersByApp.length} منصة</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ordersByApp.map((app) => (
              <AppCard key={app.appId} {...app} />
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {/* Team Distribution Card with ProgressBar */}
          <div className="bg-card p-5 shadow-card rounded-2xl border border-border/40">
            <div>
              <h3 className="text-sm font-bold text-foreground">توزيع أداء الفريق</h3>
              <p className="text-[11px] text-muted-foreground mt-1">تقسيم الموظفين حسب الفئات التشغيلية</p>
            </div>
            <div className="space-y-4 mt-4">
              {[
                { key: 'excellent', label: 'ممتاز', value: distribution.excellent },
                { key: 'good', label: 'جيد', value: distribution.good },
                { key: 'average', label: 'متوسط', value: distribution.average },
                { key: 'weak', label: 'ضعيف', value: distribution.weak },
              ].map((row) => {
                const total = distribution.excellent + distribution.good + distribution.average + distribution.weak;
                const pct = total > 0 ? Math.round((row.value / total) * 100) : 0;
                return (
                  <ProgressBar
                    key={row.key}
                    value={pct}
                    max={100}
                    label={`${row.label} (${row.value} مندوب)`}
                    showLabel={true}
                  />
                );
              })}
            </div>
          </div>

          {/* City Performance Card */}
          <div className="bg-card p-5 shadow-card rounded-2xl border border-border/40">
            <h3 className="text-sm font-bold text-foreground mb-4">حسب المدينة</h3>
            <div className="space-y-3">
              {ordersByCity.map((row) => (
                <div key={row.city} className="rounded-xl bg-muted/30 px-4 py-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">{row.city}</span>
                  <span className="text-lg font-black text-foreground">{row.orders.toLocaleString('en-US')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. Detailed Rider Performance Table ──────────────────────────── */}
      {allProfiles.length > 0 && (
        <PerformanceDetailedTable riders={allProfiles} onRiderClick={onRiderClick} />
      )}
    </div>
  );
}
