/**
 * Performance Engine — Pure computation layer for rider performance metrics.
 *
 * All functions are side-effect free and operate on data already fetched
 * by performanceService or dashboardService.
 *
 * Data Strategy Layers:
 *   Raw       → daily_orders, attendance (DB)
 *   Calculated → total_orders, avg_orders_per_day (DB views)
 *   Derived   → growth_rate, consistency, performance_score (this file)
 *   AI        → insights, recommendations (aiInsightsEngine.ts)
 */

import type {
  PerformanceDashboardResponse,
  PerformanceRankingEntry,
  RiderProfilePerformanceResponse,
} from '@services/performanceService';
import { tl } from '@app/i18n/literals';
import {
  daysInMonth,
  elapsedDaysInMonth,
  shiftMonth,
  type MonthKey,
} from '@shared/lib/businessMonth';

// ─── Types ───────────────────────────────────────────────────────────────────

export type TrendDirection = '↑' | '↓' | '→';
export type PerformanceTier = 'excellent' | 'good' | 'average' | 'weak';

export interface GrowthResult {
  rate: number;
  direction: TrendDirection;
  label: string;
}

export interface ComparisonResult {
  currentValue: number;
  previousValue: number;
  delta: number;
  deltaPct: number;
  direction: TrendDirection;
  formattedDelta: string;
}

export interface EnrichedValue {
  value: number;
  formatted: string;
  delta: string | null;
  enrichedText: string;
}

export interface RiderPerformanceProfile {
  employeeId: string;
  employeeName: string;
  city: string | null;
  totalOrders: number;
  activeDays: number;
  avgOrdersPerDay: number;
  consistencyRatio: number;
  growthPct: number;
  growthDirection: TrendDirection;
  targetAchievementPct: number;
  performanceScore: number;
  tier: PerformanceTier;
  rank: number;
  trendCode: 'up' | 'down' | 'stable';
}

export interface FleetPerformanceSummary {
  totalOrders: number;
  totalOrdersDelta: ComparisonResult;
  activeRiders: number;
  avgOrdersPerRider: number;
  avgOrdersPerActiveDay: number;
  projectedOrders: number | null;
  targetHitProjected: boolean | null;
  dailyRunRate: number;
  dailyRunRateDelta: ComparisonResult;
  avgOrdersDelta: ComparisonResult;
  avgPerformanceScore: number;
  topPerformer: RiderPerformanceProfile | null;
  weakestPerformer: RiderPerformanceProfile | null;
  mostImproved: RiderPerformanceProfile | null;
  mostDeclined: RiderPerformanceProfile | null;
  distribution: { excellent: number; good: number; average: number; weak: number };
}

// ─── Weights for Performance Score ───────────────────────────────────────────

const SCORE_WEIGHTS = {
  orders: 0.35,
  consistency: 0.25,
  growth: 0.15,
  attendance: 0.15,
  target: 0.1,
} as const;

// ─── Core Computations ──────────────────────────────────────────────────────

/**
 * Compute growth rate between two values.
 * Returns growth percentage, direction arrow, and Arabic label.
 */
function computeGrowthRate(current: number, previous: number): GrowthResult {
  if (previous <= 0 && current <= 0) {
    return { rate: 0, direction: '→', label: tl('لا يوجد بيانات سابقة') };
  }
  if (previous <= 0) {
    return { rate: 100, direction: '↑', label: tl('جديد هذا الشهر') };
  }

  const rate = ((current - previous) / previous) * 100;
  const rounded = Math.round(rate * 10) / 10;

  if (rounded > 2) {
    return { rate: rounded, direction: '↑', label: tl('تحسّن {{rounded}}%', { rounded }) };
  }
  if (rounded < -2) {
    return { rate: rounded, direction: '↓', label: tl('انخفاض {{rounded}}%', { rounded: Math.abs(rounded) }) };
  }
  return { rate: rounded, direction: '→', label: tl('مستقر') };
}

/**
 * Compute a unified Performance Score (0-100) for a rider.
 *
 * Formula:
 *   score = orders_score * 0.35
 *         + consistency   * 0.25
 *         + growth_bonus  * 0.15
 *         + attendance    * 0.15
 *         + target_bonus  * 0.10
 */
function computePerformanceScore(entry: {
  totalOrders: number;
  avgOrdersPerDay: number;
  activeDays: number;
  consistencyRatio: number;
  growthPct: number;
  targetAchievementPct: number;
  medianOrders?: number;
  workingDaysInMonth?: number;
}): number {
  const {
    totalOrders,
    activeDays,
    consistencyRatio,
    growthPct,
    targetAchievementPct,
    medianOrders = 300,
    workingDaysInMonth = 30,
  } = entry;

  // Orders score: normalize against median (cap at 100)
  const ordersScore = Math.min(100, (totalOrders / Math.max(medianOrders, 1)) * 100);

  // Consistency: ratio is already 0-1, convert to 0-100
  const consistencyScore = Math.min(100, consistencyRatio * 100);

  // Growth bonus: growth% mapped to 0-100 (−50% → 0, 0% → 50, +50% → 100)
  const growthScore = Math.max(0, Math.min(100, growthPct + 50));

  // Attendance: active days / working days * 100
  const attendanceScore = Math.min(100, (activeDays / Math.max(workingDaysInMonth, 1)) * 100);

  // Target achievement: cap at 100
  const targetScore = Math.min(100, targetAchievementPct);

  const raw =
    ordersScore * SCORE_WEIGHTS.orders +
    consistencyScore * SCORE_WEIGHTS.consistency +
    growthScore * SCORE_WEIGHTS.growth +
    attendanceScore * SCORE_WEIGHTS.attendance +
    targetScore * SCORE_WEIGHTS.target;

  return Math.round(Math.max(0, Math.min(100, raw)));
}

/**
 * Classify a performance score into a named tier.
 */
export function classifyPerformance(score: number): PerformanceTier {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 50) return 'average';
  return 'weak';
}

/**
 * Arabic label for a performance tier.
 */
export function tierLabel(tier: PerformanceTier): string {
  switch (tier) {
    case 'excellent': return tl('ممتاز');
    case 'good': return tl('جيد');
    case 'average': return tl('متوسط');
    case 'weak': return tl('ضعيف');
  }
}

/**
 * Design-token tone for a performance tier: one semantic colour per grade
 * (DESIGN.md §2), and the dark-mode pair comes from the token itself.
 */
export function tierTone(tier: PerformanceTier): 'success' | 'primary' | 'warning' | 'destructive' {
  switch (tier) {
    case 'excellent': return 'success';
    case 'good': return 'primary';
    case 'average': return 'warning';
    case 'weak': return 'destructive';
  }
}

/**
 * Tailwind color class for a performance tier.
 */
export function tierColorClass(tier: PerformanceTier): string {
  switch (tier) {
    case 'excellent': return 'text-success';
    case 'good': return 'text-primary';
    case 'average': return 'text-warning';
    case 'weak': return 'text-destructive';
  }
}

/**
 * Background color class for a performance tier.
 */
export function tierBgClass(tier: PerformanceTier): string {
  switch (tier) {
    case 'excellent': return 'bg-success/10';
    case 'good': return 'bg-primary/10';
    case 'average': return 'bg-warning/10';
    case 'weak': return 'bg-destructive/10';
  }
}

// ─── Comparison ─────────────────────────────────────────────────────────────

/**
 * Compare two values and produce a rich comparison result.
 */
export function compareValues(current: number, previous: number): ComparisonResult {
  const delta = current - previous;
  const growth = computeGrowthRate(current, previous);

  const sign = delta > 0 ? '+' : '';
  const formattedDelta = previous > 0
    ? `${growth.direction} ${sign}${growth.rate}%`
    : growth.label;

  return {
    currentValue: current,
    previousValue: previous,
    delta,
    deltaPct: growth.rate,
    direction: growth.direction,
    formattedDelta,
  };
}

// ─── Enrichment ─────────────────────────────────────────────────────────────

/**
 * Enrich a value with comparison delta for display.
 * "300" → "300 (↑ +15%)"
 */
export function enrichWithDelta(
  value: number,
  previous: number | null | undefined,
  unit = '',
): EnrichedValue {
  const formatted = value.toLocaleString('en-US') + (unit ? ` ${unit}` : '');

  if (previous == null || previous === 0) {
    return { value, formatted, delta: null, enrichedText: formatted };
  }

  const comparison = compareValues(value, previous);
  const delta = comparison.formattedDelta;
  const enrichedText = `${formatted} (${delta})`;

  return { value, formatted, delta, enrichedText };
}

// ─── Ranking & Profiles ─────────────────────────────────────────────────────

/**
 * Transform ranking entries into full performance profiles with scores.
 */
export function buildRiderProfiles(
  entries: PerformanceRankingEntry[],
  medianOrders?: number,
): RiderPerformanceProfile[] {
  const median = medianOrders ?? computeMedian(entries.map((e) => e.totalOrders ?? 0));

  return entries.map((entry) => {
    const totalOrders = entry.totalOrders ?? 0;
    const avgOrdersPerDay = entry.avgOrdersPerDay ?? 0;
    const activeDays = entry.activeDays ?? 0;
    const consistencyRatio = entry.consistencyRatio ?? 0;
    const growthPct = entry.growthPct ?? 0;
    const targetAchievementPct = entry.targetAchievementPct ?? 0;

    const computed = computePerformanceScore({
      totalOrders,
      avgOrdersPerDay,
      activeDays,
      consistencyRatio,
      growthPct,
      targetAchievementPct,
      medianOrders: median,
    });
    const score = Number.isFinite(computed) ? computed : 0;

    const growth = computeGrowthRate(100 + growthPct, 100);

    return {
      employeeId: entry.employeeId,
      employeeName: entry.employeeName,
      city: entry.city ?? null,
      totalOrders,
      activeDays,
      avgOrdersPerDay,
      consistencyRatio,
      growthPct,
      growthDirection: growth.direction,
      targetAchievementPct,
      performanceScore: score,
      tier: classifyPerformance(score),
      rank: entry.rank ?? 0,
      trendCode: entry.trendCode ?? 'stable',
    };
  });
}

/** Normalises 'YYYY-M' / 'YYYY-MM' to a month key, or null when the text is not a real month. */
function normalizeMonthKey(monthYear: string | null | undefined): MonthKey | null {
  const match = /^(\d{4})-(\d{1,2})$/.exec(monthYear ?? '');
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${match[1]}-${String(month).padStart(2, '0')}` : null;
}

/** The month being paced: `monthYear` when it is a real month, otherwise the month of `now`. */
export function pacingMonthKey(monthYear: string | null | undefined, now: Date): MonthKey {
  return (
    normalizeMonthKey(monthYear) ??
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  );
}

/** Month length and the days of it already elapsed as of `now`; elapsed never exceeds the length. */
export function monthPacing(monthKey: MonthKey, now: Date): { totalDays: number; elapsedDays: number } {
  return { totalDays: daysInMonth(monthKey), elapsedDays: elapsedDaysInMonth(monthKey, now) };
}

function calculateTargetProjections(dashboard: PerformanceDashboardResponse): { projectedOrders: number | null; targetHitProjected: boolean | null; dailyRunRate: number; previousDailyRunRate: number } {
  let projectedOrders: number | null = null;
  let targetHitProjected: boolean | null = null;
  let dailyRunRate = 0;
  let previousDailyRunRate = 0;
  if (!dashboard.monthYear) {
    return { projectedOrders, targetHitProjected, dailyRunRate, previousDailyRunRate };
  }

  const monthKey = normalizeMonthKey(dashboard.monthYear);
  if (!monthKey) {
    return { projectedOrders, targetHitProjected, dailyRunRate, previousDailyRunRate };
  }

  const { totalDays, elapsedDays } = monthPacing(monthKey, new Date());

  dailyRunRate = elapsedDays > 0 ? dashboard.summary.totalOrders / elapsedDays : 0;
  projectedOrders = Math.round(dailyRunRate * totalDays);
  
  if (dashboard.targets.totalTargetOrders > 0) {
    targetHitProjected = projectedOrders >= dashboard.targets.totalTargetOrders;
  }
  
  const totalDaysPrev = daysInMonth(shiftMonth(monthKey, -1));
  previousDailyRunRate = totalDaysPrev > 0 ? dashboard.comparison.month.previousOrders / totalDaysPrev : 0;

  return { projectedOrders, targetHitProjected, dailyRunRate, previousDailyRunRate };
}

/**
 * Build a comprehensive fleet summary from dashboard data.
 */
export function buildFleetSummary(
  dashboard: PerformanceDashboardResponse,
): FleetPerformanceSummary {
  const { summary, comparison, distribution, rankings } = dashboard;

  // Build profiles for all performers
  const allEntries = [
    ...rankings.topPerformers,
    ...rankings.lowPerformers,
  ];
  // Deduplicate by employeeId
  const seen = new Set<string>();
  const uniqueEntries = allEntries.filter((e) => {
    if (seen.has(e.employeeId)) return false;
    seen.add(e.employeeId);
    return true;
  });

  const profiles = buildRiderProfiles(uniqueEntries);
  const avgScore =
    profiles.length > 0
      ? Math.round(profiles.reduce((s, p) => s + p.performanceScore, 0) / profiles.length)
      : 0;

  // Find notable performers
  const topProfile = profiles.length > 0
    ? profiles.reduce((a, b) => (a.performanceScore >= b.performanceScore ? a : b), profiles[0])
    : null;
  const weakProfile = profiles.length > 0
    ? profiles.reduce((a, b) => (a.performanceScore <= b.performanceScore ? a : b), profiles[0])
    : null;

  const improvedProfiles = buildRiderProfiles(rankings.mostImproved);
  const declinedProfiles = buildRiderProfiles(rankings.mostDeclined);

  const currentActiveDays = comparison.month.currentActiveDays || 0;
  const avgOrdersPerActiveDay = currentActiveDays > 0 ? summary.totalOrders / currentActiveDays : 0;

  const { projectedOrders, targetHitProjected, dailyRunRate, previousDailyRunRate } = calculateTargetProjections(dashboard);

  const previousActiveDays = comparison.month.previousActiveDays || 0;
  const previousAvgOrdersPerActiveDay = previousActiveDays > 0 ? comparison.month.previousOrders / previousActiveDays : 0;

  return {
    totalOrders: summary.totalOrders,
    totalOrdersDelta: compareValues(
      comparison.month.currentOrders,
      comparison.month.previousOrders,
    ),
    activeRiders: summary.activeRiders,
    avgOrdersPerRider: summary.avgOrdersPerRider,
    avgOrdersPerActiveDay,
    projectedOrders,
    targetHitProjected,
    dailyRunRate,
    dailyRunRateDelta: compareValues(dailyRunRate, previousDailyRunRate),
    avgOrdersDelta: compareValues(
      avgOrdersPerActiveDay,
      previousAvgOrdersPerActiveDay
    ),
    avgPerformanceScore: avgScore,
    topPerformer: topProfile,
    weakestPerformer: weakProfile,
    mostImproved: improvedProfiles[0] ?? null,
    mostDeclined: declinedProfiles[0] ?? null,
    distribution,
  };
}

/**
 * Build a rider performance profile from the rider detail API response.
 */
export function buildRiderDetailProfile(
  response: RiderProfilePerformanceResponse,
): RiderPerformanceProfile | null {
  if (!response.employee) return null;

  const { summary: s, comparison: c, trend } = response;

  const score = computePerformanceScore({
    totalOrders: s.totalOrders,
    avgOrdersPerDay: s.avgOrdersPerDay,
    activeDays: s.activeDays,
    consistencyRatio: s.consistencyRatio,
    growthPct: c.month.growthPct,
    targetAchievementPct: s.targetAchievementPct,
  });

  const growth = computeGrowthRate(
    c.month.currentOrders,
    c.month.previousOrders,
  );

  return {
    employeeId: response.employee.employeeId,
    employeeName: response.employee.employeeName,
    city: response.employee.city ?? null,
    totalOrders: s.totalOrders,
    activeDays: s.activeDays,
    avgOrdersPerDay: s.avgOrdersPerDay,
    consistencyRatio: s.consistencyRatio,
    growthPct: c.month.growthPct,
    growthDirection: growth.direction,
    targetAchievementPct: s.targetAchievementPct,
    performanceScore: score,
    tier: classifyPerformance(score),
    rank: s.rank,
    trendCode: trend.trendCode,
  };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

// ─── Weekly Breakdown & Best Days ───────────────────────────────────────────

export interface WeeklyBreakdownItem {
  weekNumber: number;
  label: string;
  dayRangeLabel: string;
  totalOrders: number;
  activeDaysCount: number;
  avgDailyOrders: number;
  growthVsPrevWeekPct: number | null;
  shareOfTotalPct: number;
}

export interface PeakDayItem {
  date: string;
  dayName: string;
  orders: number;
}

export interface DayOfWeekAverageItem {
  dayName: string;
  dayIndex: number;
  avgOrders: number;
  totalOrders: number;
  occurrences: number;
}

export interface BestDaysAnalytics {
  topPeakDays: PeakDayItem[];
  allSortedDays: PeakDayItem[];
  bestDayOfWeek: DayOfWeekAverageItem | null;
  dayOfWeekAverages: DayOfWeekAverageItem[];
  highestSingleDayOrders: number;
}

const ARABIC_DAY_NAMES = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

function getWeekIndex(dayNum: number): number {
  if (dayNum <= 7) return 0;
  if (dayNum <= 14) return 1;
  if (dayNum <= 21) return 2;
  if (dayNum <= 28) return 3;
  return 4;
}

function groupOrdersByWeek(dailyTrend: Array<{ date: string; orders: number }>) {
  const weeksData = [
    { weekNumber: 1, label: tl('الأسبوع الأول'), dayRangeLabel: '1 - 7', ordersList: [] as number[] },
    { weekNumber: 2, label: tl('الأسبوع الثاني'), dayRangeLabel: '8 - 14', ordersList: [] as number[] },
    { weekNumber: 3, label: tl('الأسبوع الثالث'), dayRangeLabel: '15 - 21', ordersList: [] as number[] },
    { weekNumber: 4, label: tl('الأسبوع الرابع'), dayRangeLabel: '22 - 28', ordersList: [] as number[] },
    { weekNumber: 5, label: tl('الأسبوع الخامس'), dayRangeLabel: '29 - النهاية', ordersList: [] as number[] },
  ];

  for (const item of dailyTrend) {
    if (!item.date) continue;
    const dayNum = Number.parseInt(item.date.split('-')[2] ?? '0', 10);
    if (dayNum > 0) {
      const idx = getWeekIndex(dayNum);
      weeksData[idx].ordersList.push(item.orders || 0);
    }
  }

  return weeksData;
}

/**
 * Compute weekly breakdown (W1-W5) across the month from dailyTrend data.
 */
export function computeWeeklyBreakdown(
  dailyTrend: Array<{ date: string; orders: number }> = [],
): WeeklyBreakdownItem[] {
  if (!dailyTrend || dailyTrend.length === 0) return [];

  const overallTotal = dailyTrend.reduce((sum, item) => sum + (item.orders || 0), 0);
  const weeksData = groupOrdersByWeek(dailyTrend);

  const result: WeeklyBreakdownItem[] = [];
  // Weeks are compared on orders per active day, not on totals: a week with
  // fewer days (the last days of the month, or a week still in progress) would
  // otherwise read as a drop even when the daily pace held or rose.
  let prevWeekDailyRate = 0;

  for (const w of weeksData) {
    if (w.ordersList.length === 0) continue;

    const totalOrders = w.ordersList.reduce((sum, val) => sum + val, 0);
    const activeDaysCount = w.ordersList.filter((val) => val > 0).length;
    const dailyRate = activeDaysCount > 0 ? totalOrders / activeDaysCount : 0;
    const avgDailyOrders = Math.round(dailyRate);
    const shareOfTotalPct = overallTotal > 0 ? Math.round((totalOrders / overallTotal) * 100) : 0;

    const growthVsPrevWeekPct =
      prevWeekDailyRate > 0 && dailyRate > 0
        ? Math.round(((dailyRate - prevWeekDailyRate) / prevWeekDailyRate) * 100)
        : null;

    result.push({
      weekNumber: w.weekNumber,
      label: w.label,
      dayRangeLabel: w.dayRangeLabel,
      totalOrders,
      activeDaysCount,
      avgDailyOrders,
      growthVsPrevWeekPct,
      shareOfTotalPct,
    });

    if (dailyRate > 0) {
      prevWeekDailyRate = dailyRate;
    }
  }

  return result;
}

/**
 * Compute best days analysis (top 3 peak dates + best day of the week) from dailyTrend.
 */
export function computeBestDaysAnalytics(
  dailyTrend: Array<{ date: string; orders: number }> = [],
): BestDaysAnalytics {
  if (!dailyTrend || dailyTrend.length === 0) {
    return {
      topPeakDays: [],
      allSortedDays: [],
      bestDayOfWeek: null,
      dayOfWeekAverages: [],
      highestSingleDayOrders: 0,
    };
  }

  const validDays = dailyTrend
    .filter((item) => item.orders > 0)
    .map((item) => {
      const d = new Date(item.date);
      const dayIdx = Number.isNaN(d.getDay()) ? 0 : d.getDay();
      return {
        date: item.date,
        orders: item.orders,
        dayName: ARABIC_DAY_NAMES[dayIdx] ?? '',
        dayIndex: dayIdx,
      };
    });

  // Top peak days
  const sortedByOrders = [...validDays].sort((a, b) => b.orders - a.orders);
  const allSortedDays: PeakDayItem[] = sortedByOrders.map((item) => ({
    date: item.date,
    dayName: item.dayName,
    orders: item.orders,
  }));
  const topPeakDays = allSortedDays.slice(0, 3);

  const highestSingleDayOrders = sortedByOrders[0]?.orders ?? 0;

  // Day of week aggregation
  const dayGroupMap = new Map<number, { dayName: string; totalOrders: number; count: number }>();
  for (const item of validDays) {
    const existing = dayGroupMap.get(item.dayIndex) ?? {
      dayName: item.dayName,
      totalOrders: 0,
      count: 0,
    };
    existing.totalOrders += item.orders;
    existing.count += 1;
    dayGroupMap.set(item.dayIndex, existing);
  }

  const dayOfWeekAverages: DayOfWeekAverageItem[] = Array.from(dayGroupMap.entries()).map(
    ([dayIndex, data]) => ({
      dayName: data.dayName,
      dayIndex,
      totalOrders: data.totalOrders,
      occurrences: data.count,
      avgOrders: Math.round(data.totalOrders / Math.max(data.count, 1)),
    }),
  );

  dayOfWeekAverages.sort((a, b) => b.avgOrders - a.avgOrders);
  const bestDayOfWeek = dayOfWeekAverages[0] ?? null;

  return {
    topPeakDays,
    allSortedDays,
    bestDayOfWeek,
    dayOfWeekAverages,
    highestSingleDayOrders,
  };
}

