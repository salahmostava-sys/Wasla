import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { DASHBOARD_TRANSLATIONS } from '@app/i18n/dashboard';
import type { PerformanceRankingEntry } from '@services/performanceService';
import { DashboardLeaderboardShowcase } from './DashboardLeaderboardShowcase';
import { DashboardOperationalPulseBar } from './DashboardOperationalPulseBar';

const ARABIC = /[\u0600-\u06FF]/;

const entry = (id: string, rank: number): PerformanceRankingEntry =>
  ({
    employeeId: id,
    employeeName: `Rider ${id}`,
    city: null,
    rank,
    totalOrders: 120,
    avgOrdersPerDay: 12.5,
    activeDays: 10,
    growthPct: 4.2,
    targetAchievementPct: 90,
  }) as unknown as PerformanceRankingEntry;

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

  it('renders the leaderboard without hard-coded Arabic', async () => {
    await i18n.changeLanguage('en');
    const { container } = render(
      <DashboardLeaderboardShowcase
        topPerformers={[entry('a', 1), entry('b', 2), entry('c', 3)]}
        mostImproved={[entry('d', 4)]}
      />,
    );

    expect(container.textContent).toContain('Top 3');
    expect(container.textContent).toContain('Most improved');
    expect(ARABIC.test(container.textContent ?? '')).toBe(false);
  });

  it('renders the pulse bar without hard-coded Arabic', async () => {
    await i18n.changeLanguage('en');
    const { container } = render(
      <DashboardOperationalPulseBar
        summary={{ topPerformerToday: null, topPerformerMonth: null, activeRiders: 4, activeEmployees: 8 } as never}
        comparison={{ month: { growthPct: 3 }, week: { growthPct: -1 } } as never}
      />,
    );

    expect(container.textContent).toContain('Star of the day');
    expect(ARABIC.test(container.textContent ?? '')).toBe(false);
  });
});
