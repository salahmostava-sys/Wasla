import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardPerformanceOverviewTab } from './DashboardPerformanceOverviewTab';
import type { PerformanceDashboardResponse } from '@services/performanceService';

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
  ordersByCity: [
    { city: 'makkah', orders: 800 },
  ],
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
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks target pacing using calendar days separately from pooled rider days', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 11, 12));
    const dashboard: PerformanceDashboardResponse = {
      ...mockDashboardResponse,
      monthYear: '2026-10',
      comparison: {
        ...mockDashboardResponse.comparison,
        month: { ...mockDashboardResponse.comparison.month, currentActiveDays: 298 },
      },
    };

    render(<DashboardPerformanceOverviewTab loading={false} dashboard={dashboard} />);

    expect(screen.getByText('11 من 31 يوماً منقضياً')).toBeInTheDocument();
    expect(screen.getByText('المطلوب 12.5/يوم لآخر 20 يوم')).toBeInTheDocument();
  });

  it('handles completed and future months cleanly in target pacing', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 15, 12));

    const { rerender } = render(
      <DashboardPerformanceOverviewTab
        loading={false}
        dashboard={{ ...mockDashboardResponse, monthYear: '2026-08' }}
      />,
    );
    expect(screen.getByText('انتهت الفترة الزمنية للشهر')).toBeInTheDocument();

    rerender(
      <DashboardPerformanceOverviewTab
        loading={false}
        dashboard={{ ...mockDashboardResponse, monthYear: '2026-10', summary: { ...mockDashboardResponse.summary, totalOrders: 0 } }}
      />,
    );
    expect(screen.getByText('لم يبدأ الشهر بعد')).toBeInTheDocument();
  });

  it('renders loading skeletons when loading or data is not yet available', () => {
    const { container, rerender } = render(
      <DashboardPerformanceOverviewTab loading={true} dashboard={null} />,
    );
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);

    rerender(<DashboardPerformanceOverviewTab loading={false} dashboard={null} />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it('renders the four core KPIs, platforms, cities, and alerts radar without removed noise panels', () => {
    const dashboardWithAlerts: PerformanceDashboardResponse = {
      ...mockDashboardResponse,
      alerts: [
        {
          alertType: 'declining',
          severity: 'high',
          employeeId: 'emp-3',
          employeeName: 'خالد ناصر',
          totalOrders: 15,
          activeDays: 3,
          growthPct: -35.5,
          targetAchievementPct: 40,
        },
      ],
    };

    render(<DashboardPerformanceOverviewTab loading={false} dashboard={dashboardWithAlerts} />);

    expect(screen.getByText('إجمالي الطلبات')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('تحقيق المستهدف')).toBeInTheDocument();
    expect(screen.getByText('الأسطول الميداني النشط')).toBeInTheDocument();
    expect(screen.getByText('إنتاجية المندوب')).toBeInTheDocument();

    expect(screen.getByText('جاهز')).toBeInTheDocument();
    expect(screen.getByText('مكة المكرمة')).toBeInTheDocument();

    expect(screen.getByText('رادار التنبيهات التشغيلية ومخاطر الأداء')).toBeInTheDocument();
    expect(screen.getByText('خالد ناصر')).toBeInTheDocument();
    expect(screen.getByText('هبوط في الإنتاجية')).toBeInTheDocument();

    expect(screen.queryByText(/AI Operational Insights/)).not.toBeInTheDocument();
    expect(screen.queryByText('منصة التتويج وأبطال الإنتاجية')).not.toBeInTheDocument();
    expect(screen.queryByText('توزيع كفاءة الفريق')).not.toBeInTheDocument();
  });
});
