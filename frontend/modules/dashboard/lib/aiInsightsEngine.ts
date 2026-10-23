/**
 * محرك التحليلات الذكية — ينتج رؤى وتوصيات وتحليلات أداء المناديب
 * من بيانات الأداء الفعلية.
 *
 * طبقة البيانات: خام → محسوب → مشتق → تحليلات (هذا الملف)
 *
 * جميع الدوال صافية (pure) وبلا حالة (stateless).
 */

import {
  type RiderPerformanceProfile,
  type FleetPerformanceSummary,
  type PerformanceTier,
  tierLabel,
  classifyPerformance,
} from './performanceEngine';
import { tl } from '@app/i18n/literals';

// ─── Types ───────────────────────────────────────────────────────────────────

export type InsightSeverity = 'success' | 'info' | 'warning' | 'critical';
export type AlertCategory = 'sudden_drop' | 'absence' | 'weak_performance' | 'exceptional';
export type RecommendationType = 'reward' | 'follow_up' | 'warning' | 'improve';
export type PerformanceTrend = 'improving' | 'declining' | 'stable';

/**
 * Presentation-agnostic icon keys. This engine names *what the icon means*; the
 * view layer maps each key to a Lucide component. These fields used to carry
 * emoji literals, which DESIGN.md §8 bans and which also hard-wired a rendering
 * choice into business logic.
 */
export type InsightIconKey =
  | 'trend_up'
  | 'trend_down'
  | 'trend_flat'
  | 'top_performer'
  | 'at_risk'
  | 'critical'
  | 'team_strength'
  | 'breakout'
  | 'inactive';

export type RecommendationIconKey = 'reward' | 'follow_up' | 'critical' | 'improve';

export interface AIInsight {
  id: string;
  text: string;
  severity: InsightSeverity;
  icon: InsightIconKey;
}

export interface AIAlert {
  id: string;
  employeeId: string;
  employeeName: string;
  category: AlertCategory;
  severity: InsightSeverity;
  message: string;
  detail: string;
  value: number;
}

export interface AIRecommendation {
  id: string;
  type: RecommendationType;
  title: string;
  description: string;
  riders: Array<{ employeeId: string; employeeName: string; reason: string }>;
  severity: InsightSeverity;
  icon: RecommendationIconKey;
}


export interface RiderAIAnalysis {
  performanceTrend: PerformanceTrend;
  isConsistent: boolean;
  needsFollowUp: boolean;
  performanceScore: number;
  tier: PerformanceTier;
  judgmentText: string;
  details: string[];
}

export interface FleetAIInsights {
  insights: AIInsight[];
  alerts: AIAlert[];
  recommendations: AIRecommendation[];
  summaryText: string;
}

// ─── Fleet-Level Insights ───────────────────────────────────────────────────

/**
 * Generate comprehensive AI insights from fleet performance data.
 */
export function generateFleetInsights(
  riders: RiderPerformanceProfile[],
  summary: FleetPerformanceSummary,
): FleetAIInsights {
  const insights = buildInsights(riders, summary);
  const alerts = generateAlerts(riders);
  const recommendations = generateRecommendations(riders);
  const summaryText = buildSummaryText(riders, summary);

  return { insights, alerts, recommendations, summaryText };
}

function buildInsights(
  riders: RiderPerformanceProfile[],
  summary: FleetPerformanceSummary,
): AIInsight[] {
  const insights: AIInsight[] = [];

  // 1. Overall performance trend
  const growthDir = summary.totalOrdersDelta.direction;
  const growthPct = Math.abs(summary.totalOrdersDelta.deltaPct);
  if (growthDir === '↑') {
    insights.push({
      id: 'fleet-growth',
      text: tl('إجمالي الطلبات ارتفع بنسبة {{value}}% مقارنة بالشهر الماضي — أداء ممتاز للفريق', { value: growthPct.toFixed(1) }),
      severity: 'success',
      icon: 'trend_up',
    });
  } else if (growthDir === '↓') {
    insights.push({
      id: 'fleet-decline',
      text: tl('إجمالي الطلبات انخفض بنسبة {{value}}% — يحتاج متابعة عاجلة', { value: growthPct.toFixed(1) }),
      severity: 'warning',
      icon: 'trend_down',
    });
  } else {
    insights.push({
      id: 'fleet-stable',
      text: tl('أداء الفريق مستقر مقارنة بالشهر الماضي'),
      severity: 'info',
      icon: 'trend_flat',
    });
  }

  // 2. Top performer highlight
  if (summary.topPerformer) {
    insights.push({
      id: 'top-performer',
      text: tl('الأعلى تقييماً: {{employeeName}} — تقييم {{score}}/100، {{value}} طلب ({{tier}})', { employeeName: getFirstTwoNames(summary.topPerformer.employeeName), score: summary.topPerformer.performanceScore, value: summary.topPerformer.totalOrders.toLocaleString('en-US'), tier: tierLabel(summary.topPerformer.tier) }),
      severity: 'success',
      icon: 'top_performer',
    });
  }

  // 3. Weakest performer
  if (summary.weakestPerformer && summary.weakestPerformer.performanceScore < 50) {
    insights.push({
      id: 'weakest-performer',
      text: tl('الأقل تقييماً: {{employeeName}} — تقييم {{score}}/100، يحتاج متابعة وتحفيز', { employeeName: getFirstTwoNames(summary.weakestPerformer.employeeName), score: summary.weakestPerformer.performanceScore }),
      severity: 'warning',
      icon: 'at_risk',
    });
  }

  // 4. Distribution insight
  const { excellent, good, average, weak } = summary.distribution;
  const total = excellent + good + average + weak;
  if (total > 0) {
    const excellentPct = Math.round((excellent / total) * 100);
    const weakPct = Math.round((weak / total) * 100);

    if (weakPct > 25) {
      insights.push({
        id: 'high-weak-ratio',
        text: tl('{{weakPct}}% من المناديب في الفئة الضعيفة — نسبة مقلقة تحتاج خطة تطوير', { weakPct }),
        severity: 'critical',
        icon: 'critical',
      });
    } else if (excellentPct > 40) {
      insights.push({
        id: 'strong-team',
        text: tl('{{excellentPct}}% من المناديب في الفئة الممتازة — فريق قوي', { excellentPct }),
        severity: 'success',
        icon: 'team_strength',
      });
    }
  }

  // 5. Most improved
  if (summary.mostImproved && summary.mostImproved.growthPct > 10) {
    insights.push({
      id: 'most-improved',
      text: tl('أكبر تحسّن: {{employeeName}} — ارتفع أداؤه {{value}}%', { employeeName: getFirstTwoNames(summary.mostImproved.employeeName), value: summary.mostImproved.growthPct.toFixed(0) }),
      severity: 'success',
      icon: 'breakout',
    });
  }

  // 6. Most declined
  if (summary.mostDeclined && summary.mostDeclined.growthPct < -15) {
    insights.push({
      id: 'most-declined',
      text: tl('أكبر انخفاض: {{employeeName}} — انخفض أداؤه {{value}}%', { employeeName: getFirstTwoNames(summary.mostDeclined.employeeName), value: Math.abs(summary.mostDeclined.growthPct).toFixed(0) }),
      severity: 'warning',
      icon: 'trend_down',
    });
  }

  // 7. Inactive riders
  const inactive = riders.filter((r) => r.activeDays <= 2);
  if (inactive.length > 0) {
    insights.push({
      id: 'inactive-riders',
      text: tl('{{inactiveCount}} مندوب غير نشط (أقل من 3 أيام عمل) — تحقق من حالتهم', { inactiveCount: inactive.length }),
      severity: 'warning',
      icon: 'inactive',
    });
  }

  return insights;
}

// ─── Alerts ─────────────────────────────────────────────────────────────────

function buildSuddenDropAlert(rider: RiderPerformanceProfile): AIAlert | null {
  // Ignore drops if the performance score is still good or total orders is very small
  if (rider.growthPct >= -20 || rider.performanceScore >= 75 || rider.totalOrders < 15) return null;
  const name = getFirstTwoNames(rider.employeeName);
  return {
    id: `drop-${rider.employeeId}`,
    employeeId: rider.employeeId,
    employeeName: name,
    category: 'sudden_drop',
    severity: rider.growthPct < -40 && rider.performanceScore < 50 ? 'critical' : 'warning',
    message: tl('انخفاض مفاجئ في أداء {{name}}', { name }),
    detail: tl('انخفض بنسبة {{value}}% عن الشهر الماضي', { value: Math.abs(rider.growthPct).toFixed(0) }),
    value: rider.growthPct,
  };
}

function buildAbsenceAlert(rider: RiderPerformanceProfile): AIAlert | null {
  if (rider.activeDays > 3 || rider.totalOrders >= 20) return null;
  const name = getFirstTwoNames(rider.employeeName);
  return {
    id: `absent-${rider.employeeId}`,
    employeeId: rider.employeeId,
    employeeName: name,
    category: 'absence',
    severity: rider.activeDays === 0 ? 'critical' : 'warning',
    message: tl('{{name}} شبه غائب', { name }),
    detail: tl('عمل {{activeDays}} أيام فقط مع {{totalOrders}} طلب', { activeDays: rider.activeDays, totalOrders: rider.totalOrders }),
    value: rider.activeDays,
  };
}

function buildWeakPerformanceAlert(rider: RiderPerformanceProfile): AIAlert | null {
  if (rider.performanceScore >= 35 || rider.activeDays <= 5) return null;
  const name = getFirstTwoNames(rider.employeeName);
  return {
    id: `weak-${rider.employeeId}`,
    employeeId: rider.employeeId,
    employeeName: name,
    category: 'weak_performance',
    severity: rider.performanceScore < 20 ? 'critical' : 'warning',
    message: tl('أداء {{name}} ضعيف مستمر', { name }),
    detail: tl('تقييم {{performanceScore}}/100 — {{tier}}', { performanceScore: rider.performanceScore, tier: tierLabel(rider.tier) }),
    value: rider.performanceScore,
  };
}

function buildExceptionalAlert(rider: RiderPerformanceProfile): AIAlert | null {
  // Require both high performance and significant volume to be "exceptional"
  if (rider.performanceScore < 90 || rider.growthPct <= 5 || rider.totalOrders < 50) return null;
  const name = getFirstTwoNames(rider.employeeName);
  return {
    id: `exceptional-${rider.employeeId}`,
    employeeId: rider.employeeId,
    employeeName: name,
    category: 'exceptional',
    severity: 'success',
    message: tl('أداء استثنائي من {{name}}', { name }),
    detail: tl('تقييم {{performanceScore}}/100 مع تحسّن {{value}}%', { performanceScore: rider.performanceScore, value: rider.growthPct.toFixed(0) }),
    value: rider.performanceScore,
  };
}

const ALERT_BUILDERS = [
  buildSuddenDropAlert,
  buildAbsenceAlert,
  buildWeakPerformanceAlert,
  buildExceptionalAlert,
];

/**
 * Generate AI-powered alerts for individual riders.
 */
function generateAlerts(riders: RiderPerformanceProfile[]): AIAlert[] {
  const alerts: AIAlert[] = [];

  for (const rider of riders) {
    for (const builder of ALERT_BUILDERS) {
      const alert = builder(rider);
      if (alert) alerts.push(alert);
    }
  }

  // Sort: critical first
  const severityOrder: Record<InsightSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
    success: 3,
  };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return alerts;
}

// ─── Recommendations ────────────────────────────────────────────────────────

/**
 * Generate AI recommendations based on rider performance data.
 */
function generateRecommendations(
  riders: RiderPerformanceProfile[],
): AIRecommendation[] {
  const recommendations: AIRecommendation[] = [];

  // 1. Reward candidates (high score + positive growth, or consistently excellent)
  const rewardCandidates = riders.filter(
    (r) => (r.performanceScore >= 85 && r.totalOrders >= 40) || (r.performanceScore >= 80 && r.growthPct > 5 && r.totalOrders >= 40),
  );
  if (rewardCandidates.length > 0) {
    recommendations.push({
      id: 'reward',
      type: 'reward',
      title: tl('مناديب يستحقون مكافأة'),
      description: tl('{{rewardCandidatesCount}} مندوب أدائهم استثنائي ومستمر', { rewardCandidatesCount: rewardCandidates.length }),
      riders: rewardCandidates.slice(0, 5).map((r) => ({
        employeeId: r.employeeId,
        employeeName: getFirstTwoNames(r.employeeName),
        reason: tl('تقييم {{performanceScore}}/100 — طلبات {{totalOrders}}', { performanceScore: r.performanceScore, totalOrders: r.totalOrders }),
      })),
      severity: 'success',
      icon: 'reward',
    });
  }

  // 2. Follow-up needed (low score or declining)
  const followUpCandidates = riders.filter(
    (r) => r.performanceScore < 40 || (r.growthPct < -15 && r.activeDays > 5),
  );
  if (followUpCandidates.length > 0) {
    recommendations.push({
      id: 'follow-up',
      type: 'follow_up',
      title: tl('مناديب يحتاجون متابعة'),
      description: tl('أداء منخفض أو متراجع: {{followUpCandidatesCount}} مندوب', { followUpCandidatesCount: followUpCandidates.length }),
      riders: followUpCandidates.slice(0, 5).map((r) => ({
        employeeId: r.employeeId,
        employeeName: getFirstTwoNames(r.employeeName),
        reason: r.performanceScore < 40
          ? tl('تقييم {{performanceScore}}/100', { performanceScore: r.performanceScore })
          : tl('انخفض {{value}}%', { value: Math.abs(r.growthPct).toFixed(0) }),
      })),
      severity: 'warning',
      icon: 'follow_up',
    });
  }

  // 3. Warning (inactive/absent)
  const absentRiders = riders.filter((r) => r.activeDays <= 3);
  if (absentRiders.length > 0) {
    recommendations.push({
      id: 'warning',
      type: 'warning',
      title: tl('مناديب غائبون أو غير نشطين'),
      description: tl('عمل أقل من 3 أيام: {{absentRidersCount}} مندوب', { absentRidersCount: absentRiders.length }),
      riders: absentRiders.slice(0, 5).map((r) => ({
        employeeId: r.employeeId,
        employeeName: getFirstTwoNames(r.employeeName),
        reason: tl('{{activeDays}} أيام عمل — {{totalOrders}} طلب', { activeDays: r.activeDays, totalOrders: r.totalOrders }),
      })),
      severity: 'critical',
      icon: 'critical',
    });
  }

  // 4. Improvement plan (inconsistent performers)
  const inconsistent = riders.filter(
    (r) => r.consistencyRatio < 0.5 && r.activeDays >= 10 && r.performanceScore < 60,
  );
  if (inconsistent.length > 0) {
    recommendations.push({
      id: 'improve',
      type: 'improve',
      title: tl('مناديب يحتاجون خطة تحسين'),
      description: tl('أداء غير مستقر قابل للتحسين: {{inconsistentCount}} مندوب', { inconsistentCount: inconsistent.length }),
      riders: inconsistent.slice(0, 5).map((r) => ({
        employeeId: r.employeeId,
        employeeName: getFirstTwoNames(r.employeeName),
        reason: tl('انتظام {{value}}% — تقييم {{performanceScore}}/100', { value: Math.round(r.consistencyRatio * 100), performanceScore: r.performanceScore }),
      })),
      severity: 'info',
      icon: 'improve',
    });
  }

  return recommendations;
}

// ─── Per-Rider AI Analysis ──────────────────────────────────────────────────

function determinePerformanceTrend(growthPct: number): PerformanceTrend {
  // Use a wider margin (e.g. 10%) so small natural fluctuations aren't marked as declining/improving
  if (growthPct > 10) return 'improving';
  if (growthPct < -10) return 'declining';
  return 'stable';
}

function buildTrendDetail(growthPct: number): string {
  if (growthPct > 5) return tl('أداؤه يتحسّن بنسبة {{value}}%', { value: growthPct.toFixed(1) });
  if (growthPct < -5) return tl('أداؤه يتراجع بنسبة {{value}}%', { value: Math.abs(growthPct).toFixed(1) });
  return tl('أداؤه مستقر مقارنة بالشهر السابق');
}

function buildTargetDetail(achievementPct: number): string | null {
  if (achievementPct >= 100) return tl('حقق الهدف الشهري ({{value}}%)', { value: achievementPct.toFixed(0) });
  if (achievementPct >= 75) return tl('قريب من تحقيق الهدف ({{value}}%)', { value: achievementPct.toFixed(0) });
  if (achievementPct > 0) return tl('بعيد عن الهدف ({{value}}%)', { value: achievementPct.toFixed(0) });
  return null;
}

function buildExcellentJudgment(trend: PerformanceTrend, isConsistent: boolean): string[] {
  const parts: string[] = ['أداء ممتاز'];
  if (trend === 'improving') parts.push(tl('ويتحسّن'));
  if (isConsistent) parts.push(tl('ومنتظم'));
  parts.push(tl('— يستحق تقدير'));
  return parts;
}

function buildGoodJudgment(trend: PerformanceTrend, isConsistent: boolean): string[] {
  const parts: string[] = ['أداء جيد'];
  if (trend === 'declining') parts.push(tl('لكنه يتراجع'));
  else if (isConsistent) parts.push(tl('ومنتظم'));
  return parts;
}

function buildAverageJudgment(trend: PerformanceTrend, isConsistent: boolean): string[] {
  const parts: string[] = ['أداء متوسط'];
  if (trend === 'improving') parts.push(tl('لكنه يتحسّن'));
  else if (isConsistent === false) parts.push(tl('وغير مستقر'));
  parts.push(tl('— يحتاج تحفيز'));
  return parts;
}

function buildWeakJudgment(trend: PerformanceTrend): string[] {
  const parts: string[] = ['أداء ضعيف'];
  if (trend === 'declining') parts.push(tl('ومتراجع'));
  parts.push(tl('— يحتاج متابعة عاجلة'));
  return parts;
}

const TIER_JUDGMENT_BUILDERS: Record<PerformanceTier, (trend: PerformanceTrend, isConsistent: boolean) => string[]> = {
  excellent: buildExcellentJudgment,
  good: buildGoodJudgment,
  average: buildAverageJudgment,
  weak: buildWeakJudgment,
};

function buildJudgmentText(
  tier: PerformanceTier,
  trend: PerformanceTrend,
  isConsistent: boolean,
): string {
  return TIER_JUDGMENT_BUILDERS[tier](trend, isConsistent).join(' ');
}

/**
 * Generate an AI analysis for a single rider.
 */
export function analyzeRider(rider: RiderPerformanceProfile): RiderAIAnalysis {
  const details: string[] = [];

  // Determine trend
  const performanceTrend = determinePerformanceTrend(rider.growthPct);
  details.push(buildTrendDetail(rider.growthPct));

  // Consistency check
  const isConsistent = rider.consistencyRatio >= 0.6;
  if (isConsistent) {
    details.push(tl('منتظم في العمل والإنتاجية'));
  } else {
    details.push(tl('غير منتظم ({{value}}% انتظام)', { value: Math.round(rider.consistencyRatio * 100) }));
  }

  // Target achievement
  const targetDetail = buildTargetDetail(rider.targetAchievementPct);
  if (targetDetail) details.push(targetDetail);

  // Average orders per day
  details.push(tl('متوسط {{value}} طلب/يوم — {{activeDays}} يوم عمل', { value: rider.avgOrdersPerDay.toFixed(1), activeDays: rider.activeDays }));

  // Follow-up need
  // Only flag for follow-up if their score is truly low, or they dropped significantly and are underperforming.
  const needsFollowUp =
    (rider.performanceScore < 40 && rider.activeDays > 0) ||
    (rider.growthPct < -25 && rider.performanceScore < 60) ||
    rider.activeDays <= 3 ||
    (rider.consistencyRatio < 0.4 && rider.activeDays > 10 && rider.performanceScore < 60);

  // Build judgment text
  const tier = classifyPerformance(rider.performanceScore);
  const judgmentText = buildJudgmentText(tier, performanceTrend, isConsistent);

  return {
    performanceTrend,
    isConsistent,
    needsFollowUp,
    performanceScore: rider.performanceScore,
    tier,
    judgmentText,
    details,
  };
}

// ─── Summary Text Builder ───────────────────────────────────────────────────

function buildSummaryText(
  riders: RiderPerformanceProfile[],
  summary: FleetPerformanceSummary,
): string {
  const parts: string[] = [];

  // Fleet size
  const delta = summary.totalOrdersDelta;
  parts.push(
    tl('الفريق يضم {{activeRiders}} مندوب نشط', { activeRiders: summary.activeRiders }),
    tl('بإجمالي {{value}} طلب ({{formattedDelta}})', { value: summary.totalOrders.toLocaleString('en-US'), formattedDelta: delta.formattedDelta }),
    tl('متوسط التقييم: {{avgPerformanceScore}}/100', { avgPerformanceScore: summary.avgPerformanceScore }),
  );

  // Distribution
  const { excellent, weak } = summary.distribution;
  if (excellent > 0) parts.push(tl('ممتاز: {{excellent}} مندوب', { excellent }));
  if (weak > 0) parts.push(tl('ضعيف: {{weak}} مندوب', { weak }));

  // Alerts count
  const alertRiders = riders.filter(
    (r) => r.performanceScore < 35 || r.growthPct < -20 || r.activeDays <= 3,
  );
  if (alertRiders.length > 0) {
    parts.push(tl('تنبيهات أداء المناديب: {{alertRidersCount}}', { alertRidersCount: alertRiders.length }));
  }

  return parts.join(' • ');
}

// ─── AI Chat System Prompt Builder ──────────────────────────────────────────

// ─── Helpers ────────────────────────────────────────────────────────────────

function getFirstTwoNames(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.slice(0, 2).join(' ');
}
