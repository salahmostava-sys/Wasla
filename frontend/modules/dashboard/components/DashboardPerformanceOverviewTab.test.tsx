import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps aggregated rider-days separate from elapsed calendar days', () => {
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
    expect(screen.getByText('298 يوم عمل مجمّع للمناديب')).toBeInTheDocument();
  });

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
    expect(screen.getByText('المعدل اليومي للطلبات')).toBeInTheDocument();
    expect(screen.getByText('الأسطول الميداني النشط')).toBeInTheDocument();
    expect(screen.getByText('إنتاجية المندوب')).toBeInTheDocument();
    expect(screen.getByText('مؤشر جودة الأسطول')).toBeInTheDocument();
  });

  it('renders operational pulse bar, alerts radar, and leaderboard when data is available', () => {
    const enrichedResponse: PerformanceDashboardResponse = {
      ...mockDashboardResponse,
      summary: {
        ...mockDashboardResponse.summary,
        topPerformerToday: { employeeId: 'emp-1', employeeName: 'أحمد محمود', totalOrders: 32 },
        topPerformerMonth: { employeeId: 'emp-2', employeeName: 'سعيد العلي', totalOrders: 420, rank: 1 },
      },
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
      rankings: {
        topPerformers: [
          {
            employeeId: 'emp-2',
            employeeName: 'سعيد العلي',
            city: 'الرياض',
            totalOrders: 420,
            activeDays: 25,
            avgOrdersPerDay: 16.8,
            consistencyRatio: 0.85,
            growthPct: 15.2,
            targetAchievementPct: 105,
            rank: 1,
            trendCode: 'up',
          },
        ],
        lowPerformers: [],
        mostImproved: [
          {
            employeeId: 'emp-4',
            employeeName: 'عمر شريف',
            city: 'جدة',
            totalOrders: 280,
            activeDays: 22,
            avgOrdersPerDay: 12.7,
            consistencyRatio: 0.75,
            growthPct: 45.2,
            targetAchievementPct: 90,
            rank: 4,
            trendCode: 'up',
          },
        ],
        mostDeclined: [],
      },
      monthlyTrend: [
        { monthYear: '2026-02', totalOrders: 1000, activeRiders: 9, avgOrdersPerRider: 111 },
        { monthYear: '2026-03', totalOrders: 1250, activeRiders: 10, avgOrdersPerRider: 125 },
      ],
    };

    render(
      <DashboardPerformanceOverviewTab
        loading={false}
        dashboard={enrichedResponse}
      />
    );

    // Operational Pulse Bar
    expect(screen.getByText('أحمد محمود')).toBeInTheDocument();
    expect(screen.getAllByText('سعيد العلي').length).toBeGreaterThanOrEqual(2);

    // Alerts Radar
    expect(screen.getByText('رادار التنبيهات التشغيلية ومخاطر الأداء')).toBeInTheDocument();
    expect(screen.getByText('خالد ناصر')).toBeInTheDocument();
    expect(screen.getByText('هبوط في الإنتاجية')).toBeInTheDocument();

    // Leaderboard
    expect(screen.getByText('منصة التتويج وأبطال الإنتاجية')).toBeInTheDocument();
    expect(screen.getByText('فرسان الصعود والقفزات الإيجابية')).toBeInTheDocument();
    expect(screen.getAllByText('عمر شريف').length).toBeGreaterThanOrEqual(1);

    // Multi-Month Trajectory
    expect(screen.getByText('المسار الشهري التراكمي')).toBeInTheDocument();

    // Target Pacing Card
    expect(screen.getByText('مؤشر وتيرة الهدف والتشغيل المتبقي (Target Pacing)')).toBeInTheDocument();
    expect(screen.getByText(/المعدل اليومي المطلوب/)).toBeInTheDocument();
    expect(screen.getByText('الطلبات المتبقية')).toBeInTheDocument();

    // Fleet Commitment Card
    expect(screen.getByText('مؤشر فاعلية والتزام المناديب في الشهر')).toBeInTheDocument();
    expect(screen.getByText('متوسط التواجد اليومي في الشارع')).toBeInTheDocument();
    expect(screen.getByText('معدل التزام الأسطول')).toBeInTheDocument();
    expect(screen.getByText('ملتزمون بدوام كامل')).toBeInTheDocument();

    // AI Insights Banner
    expect(screen.getByText('مركز التحليلات والتوجيه الذكي (AI Operational Insights)')).toBeInTheDocument();
  });
});
