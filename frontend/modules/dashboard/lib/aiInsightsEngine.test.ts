import { describe, expect, it } from 'vitest';
import {
  analyzeRider,
  generateFleetInsights,
} from './aiInsightsEngine';
import type {
  FleetPerformanceSummary,
  RiderPerformanceProfile,
} from './performanceEngine';

describe('aiInsightsEngine utility', () => {
  const mockRiders: RiderPerformanceProfile[] = [
    {
      employeeId: 'emp-1',
      employeeName: 'أحمد علي',
      city: 'الرياض',
      totalOrders: 500,
      growthPct: 25,
      growthDirection: '↑',
      activeDays: 25,
      avgOrdersPerDay: 20,
      targetAchievementPct: 100,
      consistencyRatio: 0.9,
      performanceScore: 90,
      tier: 'excellent',
      rank: 1,
      trendCode: 'up',
    },
    {
      employeeId: 'emp-2',
      employeeName: 'خالد عمر',
      city: 'جدة',
      totalOrders: 50,
      growthPct: -75,
      growthDirection: '↓',
      activeDays: 2,
      avgOrdersPerDay: 25,
      targetAchievementPct: 25,
      consistencyRatio: 0.2,
      performanceScore: 20,
      tier: 'weak',
      rank: 2,
      trendCode: 'down',
    },
  ];

  const fleetSummary: FleetPerformanceSummary = {
    activeRiders: 2,
    totalOrders: 550,
    totalOrdersDelta: {
      currentValue: 550,
      previousValue: 600,
      delta: -50,
      deltaPct: -8.3,
      direction: '↓',
      formattedDelta: '-50 طلب (-8.3%)',
    },
    avgOrdersPerRider: 275,
    avgOrdersPerActiveDay: 22,
    projectedOrders: 650,
    targetHitProjected: false,
    dailyRunRate: 22,
    dailyRunRateDelta: {
      currentValue: 22,
      previousValue: 24,
      delta: -2,
      deltaPct: -8.3,
      direction: '↓',
      formattedDelta: '-2 طلب/يوم (-8.3%)',
    },
    avgOrdersDelta: {
      currentValue: 275,
      previousValue: 300,
      delta: -25,
      deltaPct: -8.3,
      direction: '↓',
      formattedDelta: '-25 طلب (-8.3%)',
    },
    avgPerformanceScore: 55,
    distribution: {
      excellent: 1,
      good: 0,
      average: 0,
      weak: 1,
    },
    topPerformer: mockRiders[0],
    weakestPerformer: mockRiders[1],
    mostImproved: mockRiders[0],
    mostDeclined: mockRiders[1],
  };

  describe('generateFleetInsights', () => {
    it('generates fleet AI analytics insights, alerts, recommendations and summary text', () => {
      const analytics = generateFleetInsights(mockRiders, fleetSummary);

      expect(analytics).toHaveProperty('insights');
      expect(analytics).toHaveProperty('alerts');
      expect(analytics).toHaveProperty('recommendations');
      expect(analytics).toHaveProperty('summaryText');

      expect(analytics.insights.length).toBeGreaterThan(0);
      expect(analytics.alerts.length).toBeGreaterThan(0);
      expect(analytics.summaryText).toContain('مندوب نشط');
    });
  });

  describe('analyzeRider', () => {
    it('generates individual rider AI diagnosis and judgment text', () => {
      const diagnosis1 = analyzeRider(mockRiders[0]);
      expect(diagnosis1.performanceTrend).toBe('improving');
      expect(diagnosis1.needsFollowUp).toBe(false);

      const diagnosis2 = analyzeRider(mockRiders[1]);
      expect(diagnosis2.performanceTrend).toBe('declining');
      expect(diagnosis2.needsFollowUp).toBe(true);
    });
  });
});
