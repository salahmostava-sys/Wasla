import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DashboardFleetCommitmentCard } from './DashboardFleetCommitmentCard';
import type { RiderPerformanceProfile } from '@modules/dashboard/lib/performanceEngine';

const mockRiders: RiderPerformanceProfile[] = [
  {
    employeeId: 'r1',
    employeeName: 'أحمد محمود (ملتزم)',
    city: 'الرياض',
    totalOrders: 350,
    activeDays: 12, // 12 / 14 = 85.7% (High tier >= 75%)
    avgOrdersPerDay: 29.1,
    consistencyRatio: 0.9,
    growthPct: 5,
    growthDirection: '↑',
    targetAchievementPct: 105,
    performanceScore: 88,
    tier: 'excellent',
    rank: 1,
    trendCode: 'up',
  },
  {
    employeeId: 'r2',
    employeeName: 'سعيد العلي (متوسط)',
    city: 'جدة',
    totalOrders: 180,
    activeDays: 8, // 8 / 14 = 57.1% (Moderate tier 40%-74%)
    avgOrdersPerDay: 22.5,
    consistencyRatio: 0.75,
    growthPct: 0,
    growthDirection: '→',
    targetAchievementPct: 80,
    performanceScore: 70,
    tier: 'good',
    rank: 2,
    trendCode: 'stable',
  },
  {
    employeeId: 'r3',
    employeeName: 'خالد ناصر (متقطع)',
    city: 'الدمام',
    totalOrders: 40,
    activeDays: 3, // 3 / 14 = 21.4% (Low tier < 40%)
    avgOrdersPerDay: 13.3,
    consistencyRatio: 0.4,
    growthPct: -20,
    growthDirection: '↓',
    targetAchievementPct: 35,
    performanceScore: 42,
    tier: 'weak',
    rank: 3,
    trendCode: 'down',
  },
];

describe('DashboardFleetCommitmentCard', () => {
  it('renders all 4 commitment KPIs and commitment tiers breakdown', () => {
    render(
      <DashboardFleetCommitmentCard
        monthYear="2026-09"
        riders={mockRiders}
        totalRegisteredEmployees={10}
        activeRidersCount={3}
        currentActiveDays={14}
      />,
    );

    // Title & Subtitle
    expect(screen.getByText('مؤشر فاعلية والتزام المناديب في الشهر')).toBeInTheDocument();
    expect(screen.getByText(/قياس التواجد الميداني الفعلي/)).toBeInTheDocument();

    // 4 Key KPIs
    expect(screen.getByText('متوسط التواجد اليومي في الشارع')).toBeInTheDocument();
    expect(screen.getByText('معدل التزام الأسطول')).toBeInTheDocument();
    expect(screen.getByText('المناديب النشطون فعلياً')).toBeInTheDocument();
    expect(screen.getByText('متوسط أيام العمل')).toBeInTheDocument();

    // 3 Tiers
    expect(screen.getByText('ملتزمون بدوام كامل')).toBeInTheDocument();
    expect(screen.getByText('دوام متوسط / متذبذب')).toBeInTheDocument();
    expect(screen.getByText('حضور متقطع / ضعيف')).toBeInTheDocument();

    // Calculation checks: total active days = 12 + 8 + 3 = 23.
    // Elapsed days = 14. Avg daily riders on road = 23 / 14 = 1.6
    expect(screen.getByText('1.6')).toBeInTheDocument();

    // Utilization: 1.6 / 3 = 53%
    expect(screen.getByText('53%')).toBeInTheDocument();
  });

  it('allows expanding a tier and clicking a rider profile', () => {
    const handleRiderClick = vi.fn();

    render(
      <DashboardFleetCommitmentCard
        monthYear="2026-09"
        riders={mockRiders}
        totalRegisteredEmployees={10}
        activeRidersCount={3}
        currentActiveDays={14}
        onRiderClick={handleRiderClick}
      />,
    );

    // Click on High Commitment tier button
    const highTierBtn = screen.getByText('ملتزمون بدوام كامل').closest('button');
    expect(highTierBtn).not.toBeNull();
    fireEvent.click(highTierBtn!);

    // Should display the rider in that tier
    expect(screen.getByText('أحمد محمود (ملتزم)')).toBeInTheDocument();
    expect(screen.getByText(/12 يوم عمل/)).toBeInTheDocument();

    // Click rider name
    fireEvent.click(screen.getByText('أحمد محمود (ملتزم)'));
    expect(handleRiderClick).toHaveBeenCalledWith('r1');
  });
});
