import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { DASHBOARD_TRANSLATIONS } from '@app/i18n/dashboard';
import type { PerformanceDashboardResponse } from '@services/performanceService';
import { DashboardPerformanceOverviewTab } from './DashboardPerformanceOverviewTab';
import { DashboardWeeklyBestDaysCard } from './DashboardWeeklyBestDaysCard';

const ARABIC = /[\u0600-\u06FF]/;

const englishDashboard: PerformanceDashboardResponse = {
  monthYear: '2026-09',
  effectiveEndDate: '2026-09-30',
  leaderboardDate: '2026-09-30',
  summary: {
    totalOrders: 980,
    activeRiders: 8,
    activeEmployees: 10,
    avgOrdersPerRider: 122.5,
    topPerformerToday: null,
    lowPerformerToday: null,
    topPerformerMonth: null,
    lowPerformerMonth: null,
  },
  comparison: {
    month: {
      currentOrders: 980,
      previousOrders: 900,
      growthPct: 8.9,
      currentActiveDays: 120,
      previousActiveDays: 110,
      activeDaysDelta: 10,
    },
    week: { currentOrders: 240, previousOrders: 220, growthPct: 9.1 },
  },
  targets: { totalTargetOrders: 1200, targetAchievementPct: 81.7 },
  distribution: { excellent: 4, good: 2, average: 1, weak: 1 },
  ordersByApp: [
    {
      appId: 'hunger',
      appName: 'HungerStation',
      brandColor: '#f59e0b',
      textColor: '#111827',
      orders: 980,
      riders: 8,
      targetOrders: 1200,
      targetAchievementPct: 81.7,
      previousOrders: 900,
      growthPct: 8.9,
    },
  ],
  ordersByCity: [{ city: 'jeddah', orders: 980 }],
  dailyTrend: [{ date: '2026-09-05', orders: 140 }],
  monthlyTrend: [],
  rankings: { topPerformers: [], lowPerformers: [], mostImproved: [], mostDeclined: [] },
  alerts: [],
};

afterEach(async () => {
  // Unmount first so switching the language back does not update a mounted tree outside act().
  cleanup();
  await i18n.changeLanguage('ar');
});

describe('dashboard copy in English (audit H-5)', () => {
  it('has an Arabic and an Arabic-free English value for every dashboard key', () => {
    for (const [key, ar, en] of DASHBOARD_TRANSLATIONS) {
      expect(ar, key).not.toBe('');
      expect(en, key).not.toBe('');
      expect(ARABIC.test(en), `${key} English value contains Arabic`).toBe(false);
    }
  });

  it('renders the overview tab without hard-coded Arabic', async () => {
    await i18n.changeLanguage('en');
    const { container } = render(
      <DashboardPerformanceOverviewTab loading={false} dashboard={englishDashboard} />,
    );

    expect(container.textContent).toContain('Total orders');
    expect(container.textContent).toContain('Platform performance');
    expect(ARABIC.test(container.textContent ?? '')).toBe(false);
  });

  it('renders the weekly timeline view without hard-coded Arabic', async () => {
    await i18n.changeLanguage('en');
    const { container } = render(
      <DashboardWeeklyBestDaysCard dailyTrend={englishDashboard.dailyTrend} />,
    );

    expect(container.textContent).toContain('Week-by-week comparison');
    expect(ARABIC.test(container.textContent ?? '')).toBe(false);
  });
});
