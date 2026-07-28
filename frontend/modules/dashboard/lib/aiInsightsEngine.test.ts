import { describe, expect, it } from 'vitest';
import {
  analyzeRider,
  generateFleetInsights,
  type RiderPerformanceProfile,
} from './aiInsightsEngine';
import type { FleetPerformanceSummary } from './performanceEngine';

describe('aiInsightsEngine utility', () => {
  const mockRiders: RiderPerformanceProfile[] = [
    {
      employeeId: 'emp-1',
      employeeName: 'أحمد علي',
      city: 'الرياض',
      thisMonthOrders: 500,
      lastMonthOrders: 400,
      growthPct: 25,
      activeDays: 25,
      dailyAverage: 20,
      avgOrdersPerDay: 20,
      targetAchievementPct: 100,
      consistencyRatio: 0.9,
      performanceScore: 90,
    },
    {
      employeeId: 'emp-2',
      employeeName: 'خالد عمر',
      city: 'جدة',
      thisMonthOrders: 50,
      lastMonthOrders: 200,
      growthPct: -75,
      activeDays: 2,
      dailyAverage: 25,
      avgOrdersPerDay: 25,
      targetAchievementPct: 25,
      consistencyRatio: 0.2,
      performanceScore: 20,
    },
  ];

  const fleetSummary: FleetPerformanceSummary = {
    totalRiders: 2,
    activeRiders: 2,
    totalOrders: 550,
    lastMonthOrders: 600,
    totalOrdersDelta: {
      currentValue: 550,
      previousValue: 600,
      delta: -50,
      deltaPct: -8.3,
      direction: '↓',
      formattedDelta: '-50 طلب (-8.3%)',
    },
    avgOrdersPerRider: 275,
    avgPerformanceScore: 55,
    distribution: {
      excellent: 1,
      good: 0,
      average: 0,
      weak: 1,
    },
    topRider: mockRiders[0],
    needsAttentionCount: 1,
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
