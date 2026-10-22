/**
 * RiderProfilePerformanceCard — Comprehensive rider profile showing
 * performance, comparison, trends, AI analysis, finance, and targets.
 */

import { formatCurrency } from '@shared/lib/formatters';

import { useMemo } from 'react';
import {
  Target,
  Calendar,
  Award,
  AlertTriangle,
  DollarSign,
} from 'lucide-react';

import type { RiderProfilePerformanceResponse } from '@services/performanceService';
import {
  buildRiderDetailProfile,
  enrichWithDelta,
} from '@modules/dashboard/lib/performanceEngine';
import {
  analyzeRider,
} from '@modules/dashboard/lib/aiInsightsEngine';
import { PerformanceScoreBadge } from './PerformanceScoreBadge';
import { ProgressFill } from '@shared/components/ui/progress-indicators';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { getContrastTextColor } from '@shared/lib/colorContrast';
import { useTranslation } from 'react-i18next';
import { withLiteralLanguage } from '@app/i18n/literals';

interface RiderProfilePerformanceCardProps {
  data: RiderProfilePerformanceResponse;
}



function ProfileStatRow({
  label,
  value,
  sub,
}: Readonly<{
  label: string;
  value: string;
  sub?: string;
}>) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/30 last:border-b-0">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="text-end">
        <span className="text-base font-bold text-foreground">{value}</span>
        {sub && <p className="text-xs text-foreground/80 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function ComparisonRow({
  label,
  current,
  previous,
  pct,
}: Readonly<{
  label: string;
  current: number;
  previous: number;
  pct: number;
}>) {
  const positive = pct >= 0;
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/30 last:border-b-0">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-foreground">{previous.toLocaleString('en-US')}</span>
        <span className="text-sm text-muted-foreground">→</span>
        <span className="text-base font-bold text-foreground">{current.toLocaleString('en-US')}</span>
        <span className={`text-sm font-bold ${positive ? 'text-success' : 'text-destructive'}`}>
          {positive ? '+' : ''}{pct.toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

function TargetProgressBar({
  value,
  target,
  pct,
}: Readonly<{
  value: number;
  target: number;
  pct: number;
}>) {
  const { t } = useTranslation();
  const clampedPct = Math.min(100, Math.max(0, pct));
  const color = (() => {
    if (clampedPct >= 100) return 'bg-success';
    if (clampedPct >= 70) return 'bg-primary';
    if (clampedPct >= 40) return 'bg-warning';
    return 'bg-destructive';
  })();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-foreground">
        <span className="font-medium">{t('dashProfileTargetLine', { target: target.toLocaleString('en-US') })}</span>
        <span className="font-bold text-base">{pct.toFixed(0)}%</span>
      </div>
      <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
        <ProgressFill value={clampedPct} className={`rounded-full ${color}`} />
      </div>
      <p className="text-xs font-medium text-foreground">
        {t('dashProfileProgressLine', { value: value.toLocaleString('en-US'), target: target.toLocaleString('en-US') })}
      </p>
    </div>
  );
}

function MonthRow({
  monthYear,
  totalOrders,
  avgOrdersPerDay,
  activeDays,
  targetPct,
}: Readonly<{
  monthYear: string;
  totalOrders: number;
  avgOrdersPerDay: number;
  activeDays: number;
  targetPct: number;
}>) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/30 last:border-b-0">
      <span className="text-base font-bold text-foreground">{monthYear}</span>
      <div className="flex items-center gap-4 text-sm font-medium text-foreground">
        <span>{t('dashOrdersCount', { count: totalOrders.toLocaleString('en-US') })}</span>
        <span>{t('dashProfilePerDay', { value: avgOrdersPerDay.toFixed(1) })}</span>
        <span>{t('dashProfileDays', { count: activeDays })}</span>
        {targetPct > 0 && (
          <span className={targetPct >= 100 ? 'text-success font-bold' : ''}>
            {targetPct.toFixed(0)}%
          </span>
        )}
      </div>
    </div>
  );
}

export function RiderProfilePerformanceCard({ data }: Readonly<RiderProfilePerformanceCardProps>) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const profile = useMemo(() => buildRiderDetailProfile(data), [data]);
  const analysis = useMemo(
    () => (profile ? withLiteralLanguage(language, () => analyzeRider(profile)) : null),
    [profile, language],
  );

  if (!profile || !analysis) {
    return (
      <div className="bg-card p-6 shadow-card text-center text-sm text-muted-foreground rounded-lg">
        {t('dashProfileNoData')}
      </div>
    );
  }

  const { summary, comparison, platforms, platformBreakdown, lastThreeMonths, salary } = data;

  return (
    <div className="space-y-4">
      {/* ── Header + Score ─────────────────────────────────────────── */}
      <div className="bg-card p-5 shadow-card rounded-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-foreground">{profile.employeeName}</h2>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {platforms.map((p) => (
                <ColorBadge
                  key={p.appId}
                  label={p.appName}
                  bg={p.brandColor}
                  fg={getContrastTextColor(p.brandColor)}
                  className="rounded-md font-bold"
                />
              ))}
              {profile.city && (
                <span className="text-xs text-muted-foreground">{profile.city}</span>
              )}
            </div>
          </div>
          <PerformanceScoreBadge score={profile.performanceScore} size="lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ── الأداء الحالي ──────────────────────────────────── */}
        <div className="bg-card p-5 shadow-card rounded-lg">
          <div className="flex items-center gap-2 mb-4">
            <Target size={20} className="text-foreground" />
            <h3 className="text-base font-bold text-foreground">{t('dashProfileCurrent')}</h3>
          </div>
          <ProfileStatRow
            label={t('dashTotalOrders')}
            value={enrichWithDelta(summary.totalOrders, comparison.month.previousOrders).enrichedText}
          />
          <ProfileStatRow
            label={t('dashProfileAvgPerDay')}
            value={summary.avgOrdersPerDay.toFixed(1)}
            sub={t('dashProfileWorkDays', { count: summary.activeDays })}
          />
          <ProfileStatRow
            label={t('dashColConsistency')}
            value={`${Math.round(summary.consistencyRatio * 100)}%`}
          />
          <ProfileStatRow
            label={t('dashProfileRank')}
            value={`#${summary.rank}`}
            sub={t('dashProfileRankOutOf', { count: summary.rankOutOf })}
          />
        </div>

        {/* ── المقارنة ──────────────────────────────────────── */}
        <div className="bg-card p-5 shadow-card rounded-lg">
          <div className="flex items-center gap-2 mb-4">
            <Calendar size={20} className="text-foreground" />
            <h3 className="text-base font-bold text-foreground">{t('dashProfileComparison')}</h3>
          </div>
          <ComparisonRow
            label={t('dashProfileMonth')}
            current={comparison.month.currentOrders}
            previous={comparison.month.previousOrders}
            pct={comparison.month.growthPct}
          />
          <ComparisonRow
            label={t('dashColAvgPerDay')}
            current={comparison.month.currentAvgOrdersPerDay}
            previous={comparison.month.previousAvgOrdersPerDay}
            pct={comparison.month.avgGrowthPct}
          />
          <ComparisonRow
            label={t('dashProfileWeek')}
            current={comparison.week.currentOrders}
            previous={comparison.week.previousOrders}
            pct={comparison.week.growthPct}
          />
          <ComparisonRow
            label={t('dashProfileWorkDaysLabel')}
            current={comparison.month.currentActiveDays}
            previous={comparison.month.previousActiveDays}
            pct={0}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ── تحليل AI ─────────────────────────────────────── */}
        <div className="bg-card p-5 shadow-card rounded-lg">
          <div className="flex items-center gap-2 mb-4">
            <Award size={20} className="text-primary" />
            <h3 className="text-base font-bold text-foreground">{t('dashProfileAiAnalysis')}</h3>
            <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">AI</span>
          </div>
          <div className="rounded-xl bg-primary/5 border border-primary/20 px-4 py-3 mb-4">
            <p className="text-base font-bold text-foreground leading-relaxed">
              {analysis.judgmentText}
            </p>
          </div>
          <div className="space-y-2">
            {analysis.details.map((detail) => (
              <div key={detail} className="flex items-start gap-2 text-sm font-medium text-foreground">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden />
                <span>{detail}</span>
              </div>
            ))}
          </div>
          {analysis.needsFollowUp && (
            <div className="flex items-center gap-2 mt-5 px-4 py-3 rounded-xl bg-warning/10 border border-warning/30">
              <AlertTriangle size={16} className="text-warning shrink-0" />
              <span className="text-sm font-bold text-warning">{t('dashProfileNeedsFollowUp')}</span>
            </div>
          )}
        </div>

        {/* ── Finance ──────────────────────────────────────── */}
        <div className="bg-card p-5 shadow-card rounded-lg">
          <div className="flex items-center gap-2 mb-4">
            <DollarSign size={20} className="text-foreground" />
            <h3 className="text-base font-bold text-foreground">{t('dashProfileFinance')}</h3>
          </div>
          {salary ? (
            <>
              <ProfileStatRow label={t('dashProfileBaseSalary')} value={`${formatCurrency(salary.baseSalary)}`} />
              <ProfileStatRow label={t('dashProfileAllowances')} value={`+${formatCurrency(salary.allowances)}`} />
              <ProfileStatRow
                label={t('dashProfileDeductions')}
                value={t('dashProfileDeductionsValue', { value: (salary.attendanceDeduction + salary.advanceDeduction + salary.externalDeduction + salary.manualDeduction).toLocaleString('en-US') })}
              />
              <div className="flex items-center justify-between py-3 mt-1 border-t-2 border-foreground/10">
                <span className="text-sm font-bold text-foreground">{t('dashProfileNetSalary')}</span>
                <span className="text-lg font-black text-foreground">
                  {formatCurrency(salary.netSalary)}
                </span>
              </div>
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                  salary.isApproved
                    ? 'bg-success/10 text-success'
                    : 'bg-warning/10 text-warning'
                }`}
              >
                {salary.isApproved ? t('dashProfileApproved') : t('dashProfileNotApproved')}
              </span>
            </>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">{t('dashProfileNoSalary')}</p>
          )}
        </div>
      </div>

      {/* ── Target Progress ──────────────────────────────────── */}
      {summary.monthlyTargetOrders > 0 && (
        <div className="bg-card p-5 shadow-card rounded-lg">
          <div className="flex items-center gap-2 mb-4">
            <Target size={20} className="text-foreground" />
            <h3 className="text-base font-bold text-foreground">{t('dashProfileTargetAchievement')}</h3>
          </div>
          <TargetProgressBar
            value={summary.totalOrders}
            target={summary.monthlyTargetOrders}
            pct={summary.targetAchievementPct}
          />
        </div>
      )}

      {/* ── Last 3 Months Trend ──────────────────────────────── */}
      {lastThreeMonths.length > 0 && (
        <div className="bg-card p-5 shadow-card rounded-lg">
          <h3 className="text-base font-bold text-foreground mb-4">{t('dashProfileLast3Months')}</h3>
          {lastThreeMonths.map((m) => (
            <MonthRow
              key={m.monthYear}
              monthYear={m.monthYear}
              totalOrders={m.totalOrders}
              avgOrdersPerDay={m.avgOrdersPerDay}
              activeDays={m.activeDays}
              targetPct={m.targetAchievementPct}
            />
          ))}
        </div>
      )}

      {/* ── Platform Breakdown ───────────────────────────────── */}
      {platformBreakdown.length > 0 && (
        <div className="bg-card p-5 shadow-card rounded-lg">
          <h3 className="text-base font-bold text-foreground mb-4">{t('dashProfilePlatformBreakdown')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {platformBreakdown.map((pb) => (
              <div
                key={pb.appId}
                className="rounded-xl p-3 text-center"
                style={{ backgroundColor: `${pb.brandColor}15`, borderColor: `${pb.brandColor}30`, borderWidth: 1 }}
              >
                <p className="text-xs font-bold" style={{ color: pb.brandColor }}>
                  {pb.appName}
                </p>
                <p className="text-lg font-black text-foreground mt-1">
                  {pb.orders.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-muted-foreground">{t('dashOrdersUnit')}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
