import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DashboardAIInsightsBanner } from './DashboardAIInsightsBanner';
import type { FleetPerformanceSummary, RiderPerformanceProfile } from '@modules/dashboard/lib/performanceEngine';

const mockRiders: RiderPerformanceProfile[] = [
  {
    employeeId: 'r1',
    employeeName: 'أحمد محمود',
    city: 'الرياض',
    totalOrders: 400,
    activeDays: 20,
    avgOrdersPerDay: 20,
    consistencyRatio: 0.9,
    growthPct: 10,
    growthDirection: '↑',
    targetAchievementPct: 100,
    performanceScore: 88,
    tier: 'excellent',
    rank: 1,
    trendCode: 'up',
  },
  {
    employeeId: 'r2',
    employeeName: 'سعيد العلي',
    city: 'جدة',
    totalOrders: 30,
    activeDays: 2, // absent/inactive candidate (<= 3 days)
    avgOrdersPerDay: 15,
    consistencyRatio: 0.3,
    growthPct: -30,
    growthDirection: '↓',
    targetAchievementPct: 20,
    performanceScore: 35, // follow-up candidate (< 40)
    tier: 'weak',
    rank: 2,
    trendCode: 'down',
  },
  {
    employeeId: 'r3',
    employeeName: 'خالد ناصر',
    city: 'الدمام',
    totalOrders: 150,
    activeDays: 14,
    avgOrdersPerDay: 10.7,
    consistencyRatio: 0.35, // inconsistent performer (< 0.5, >= 10 days, score < 60)
    growthPct: -5,
    growthDirection: '↓',
    targetAchievementPct: 60,
    performanceScore: 50,
    tier: 'average',
    rank: 3,
    trendCode: 'down',
  },
];

const mockFleetSummary: FleetPerformanceSummary = {
  activeRiders: 3,
  totalOrders: 580,
  totalOrdersDelta: { currentValue: 580, previousValue: 600, delta: -20, deltaPct: -3.3, direction: '↓', formattedDelta: '-20' },
  avgOrdersPerRider: 193.3,
  avgOrdersPerActiveDay: 16.1,
  projectedOrders: 700,
  targetHitProjected: false,
  dailyRunRate: 19.3,
  dailyRunRateDelta: { currentValue: 19.3, previousValue: 20, delta: -0.7, deltaPct: -3.5, direction: '↓', formattedDelta: '-0.7' },
  avgOrdersDelta: { currentValue: 193.3, previousValue: 200, delta: -6.7, deltaPct: -3.3, direction: '↓', formattedDelta: '-6.7' },
  avgPerformanceScore: 57.7,
  distribution: { excellent: 1, good: 0, average: 1, weak: 1 },
  topPerformer: mockRiders[0],
  weakestPerformer: mockRiders[1],
  mostImproved: mockRiders[0],
  mostDeclined: mockRiders[1],
};

describe('DashboardAIInsightsBanner', () => {
  it('renders all 3 operational follow-up recommendations side-by-side', () => {
    const { container } = render(
      <DashboardAIInsightsBanner
        riders={mockRiders}
        fleetSummary={mockFleetSummary}
      />
    );

    // Verify section header
    expect(screen.getByText('مركز التحليلات والتوجيه الذكي (AI Operational Insights)')).toBeInTheDocument();
    expect(screen.getByText('إجراءات وتوجيهات تشغيلية مقترحة')).toBeInTheDocument();

    // Verify all three operational categories are displayed
    expect(screen.getByText('مناديب يحتاجون متابعة')).toBeInTheDocument();
    expect(screen.getByText('مناديب غائبون أو غير نشطين')).toBeInTheDocument();
    expect(screen.getByText('مناديب يحتاجون خطة تحسين')).toBeInTheDocument();

    // Verify the 3-column grid container exists
    const grid3 = container.querySelector('.grid-cols-1.md\\:grid-cols-3');
    expect(grid3).toBeInTheDocument();
  });
});
