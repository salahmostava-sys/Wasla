import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DashboardPerformanceOverviewTab } from './DashboardPerformanceOverviewTab';
import type { PerformanceDashboardResponse } from '@services/performanceService';

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockDashboardResponse: PerformanceDashboardResponse = {
  monthYear: '2026-03',
  effectiveEndDate: '2026-03-31',
  leaderboardDate: '2026-03-31',
  summary: {
    totalOrders: 1250,
    activeRiders: 10,
    activeEmployees: 10,
    avgOrdersPerRider: 125,
    topPerformerToday: null,
    lowPerformerToday: null,
    topPerformerMonth: null,
    lowPerformerMonth: null,
  },
  comparison: {
    month: {
      currentOrders: 1250,
      previousOrders: 1000,
      growthPct: 25,
      currentActiveDays: 25,
      previousActiveDays: 20,
      activeDaysDelta: 5,
    },
    week: {
      currentOrders: 300,
      previousOrders: 250,
      growthPct: 20,
    },
  },
  targets: {
    totalTargetOrders: 1500,
    targetAchievementPct: 83.3,
  },
  distribution: {
    excellent: 5,
    good: 3,
    average: 2,
    weak: 0,
  },
  ordersByApp: [
    {
      appId: 'jahez',
      appName: 'جاهز',
      brandColor: '#ff0000',
      textColor: '#ffffff',
      orders: 750,
      riders: 5,
      targetOrders: 800,
      targetAchievementPct: 93.75,
      previousOrders: 600,
      growthPct: 25,
    },
  ],
  ordersByCity: [],
  dailyTrend: [],
  monthlyTrend: [],
  rankings: {
    topPerformers: [],
    lowPerformers: [],
    mostImproved: [],
    mostDeclined: [],
  },
  alerts: [],
};

describe('DashboardPerformanceOverviewTab', () => {
  it('renders loading skeleton state when loading is true', () => {
    const { container } = render(
      <DashboardPerformanceOverviewTab
        loading={true}
        dashboard={null}
      />
    );

    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it('renders fallback skeleton state when dashboard is null', () => {
    const { container } = render(
      <DashboardPerformanceOverviewTab
        loading={false}
        dashboard={null}
      />
    );

    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it('renders stats overview when dashboard data is provided', () => {
    render(
      <DashboardPerformanceOverviewTab
        loading={false}
        dashboard={mockDashboardResponse}
      />
    );

    expect(screen.getByText('إجمالي الطلبات')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('جاهز')).toBeInTheDocument();
  });
});
