import { afterEach, describe, expect, it, vi } from 'vitest';
import { withDeviceTimeZone } from '@shared/test/withDeviceTimeZone';
import type { PerformanceDashboardResponse } from '@services/performanceService';
import {
  buildFleetSummary,
  computeBestDaysAnalytics,
  computeWeeklyBreakdown,
  monthPacing,
  pacingMonthKey,
  tierBgClass,
  tierColorClass,
  tierTone,
  type PerformanceTier,
} from './performanceEngine';

describe('performanceEngine — Weekly & Best Days Analytics', () => {

  // Tiers map onto the semantic design tokens (one colour per grade); the AA text
  // shade and the dark-mode pair come from the tokens rather than palette twins.
  const tierStyles: Array<[PerformanceTier, string, string, string]> = [
    ['excellent', 'text-success', 'bg-success/10', 'success'],
    ['good', 'text-primary', 'bg-primary/10', 'primary'],
    ['average', 'text-warning', 'bg-warning/10', 'warning'],
    ['weak', 'text-destructive', 'bg-destructive/10', 'destructive'],
  ];

  it.each(tierStyles)('maps the %s tier to its semantic token styles', (tier, textClass, backgroundClass, tone) => {
    expect(tierColorClass(tier)).toBe(textClass);
    expect(tierBgClass(tier)).toBe(backgroundClass);
    expect(tierTone(tier)).toBe(tone);
  });

  describe('computeWeeklyBreakdown', () => {
    it('returns empty array when dailyTrend is empty', () => {
      expect(computeWeeklyBreakdown([])).toEqual([]);
    });

    it('correctly aggregates orders into weeks W1 through W5', () => {
      const dailyTrend = [
        { date: '2026-07-01', orders: 100 },
        { date: '2026-07-05', orders: 150 },
        { date: '2026-07-10', orders: 200 },
        { date: '2026-07-16', orders: 300 },
        { date: '2026-07-25', orders: 250 },
        { date: '2026-07-30', orders: 100 },
      ];

      const weeks = computeWeeklyBreakdown(dailyTrend);
      expect(weeks).toHaveLength(5);

      // W1: July 1 and July 5 -> 250 orders
      expect(weeks[0].weekNumber).toBe(1);
      expect(weeks[0].totalOrders).toBe(250);
      expect(weeks[0].activeDaysCount).toBe(2);

      // W2: July 10 -> 200 orders
      expect(weeks[1].weekNumber).toBe(2);
      expect(weeks[1].totalOrders).toBe(200);

      // W3: July 16 -> 300 orders
      expect(weeks[2].weekNumber).toBe(3);
      expect(weeks[2].totalOrders).toBe(300);

      // W4: July 25 -> 250 orders
      expect(weeks[3].weekNumber).toBe(4);

      // W5: July 30 -> 100 orders
      expect(weeks[4].weekNumber).toBe(5);
    });

    it('compares weeks on their daily pace, not on totals of unequal length', () => {
      const week1 = Array.from({ length: 7 }, (_, i) => ({ date: `2026-10-0${i + 1}`, orders: 500 }));
      // Week 2 has only 6 working days but a slightly higher pace per day.
      const week2 = Array.from({ length: 6 }, (_, i) => ({ date: `2026-10-${String(i + 8).padStart(2, '0')}`, orders: 510 }));
      const weeks = computeWeeklyBreakdown([...week1, ...week2]);
      expect(weeks[1].totalOrders).toBeLessThan(weeks[0].totalOrders);
      expect(weeks[1].growthVsPrevWeekPct).toBe(2);
    });
  });

  describe('computeBestDaysAnalytics', () => {
    it('returns default empty structure when dailyTrend is empty', () => {
      const res = computeBestDaysAnalytics([]);
      expect(res.topPeakDays).toEqual([]);
      expect(res.bestDayOfWeek).toBeNull();
      expect(res.highestSingleDayOrders).toBe(0);
    });

    it('identifies top 3 peak days and highest single day orders', () => {
      const dailyTrend = [
        { date: '2026-07-01', orders: 100 },
        { date: '2026-07-02', orders: 500 }, // Top 1
        { date: '2026-07-03', orders: 400 }, // Top 2
        { date: '2026-07-04', orders: 300 }, // Top 3
        { date: '2026-07-05', orders: 200 },
      ];

      const res = computeBestDaysAnalytics(dailyTrend);
      expect(res.highestSingleDayOrders).toBe(500);
      expect(res.topPeakDays).toHaveLength(3);
      expect(res.topPeakDays[0].orders).toBe(500);
      expect(res.topPeakDays[0].date).toBe('2026-07-02');
      expect(res.allSortedDays).toHaveLength(5);
      expect(res.allSortedDays.map((d) => d.orders)).toEqual([500, 400, 300, 200, 100]);
    });
  });

});

describe('performanceEngine — pacing', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const pacedMonth = (monthYear: string, totalOrders: number): PerformanceDashboardResponse =>
    ({
      monthYear,
      summary: { totalOrders, activeRiders: 0, avgOrdersPerRider: 0 },
      comparison: { month: { currentOrders: totalOrders, previousOrders: 0, currentActiveDays: 0, previousActiveDays: 0 } },
      targets: { totalTargetOrders: 0 },
      distribution: { excellent: 0, good: 0, average: 0, weak: 0 },
      rankings: { topPerformers: [], lowPerformers: [], mostImproved: [], mostDeclined: [] },
    }) as unknown as PerformanceDashboardResponse;

  it('pacing never counts more elapsed days than the month has', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-31T09:00:00Z'));

    const summary = buildFleetSummary(pacedMonth('2026-02', 56));

    // February 2026 has 28 days: 56 orders is 2 per day, never 56 / 31.
    expect(summary.dailyRunRate).toBe(2);
    expect(summary.projectedOrders).toBe(56);
  });

  it('monthPacing counts the full month once it is over and nothing before it starts', () => {
    const now = new Date('2026-05-15T09:00:00Z');
    expect(monthPacing('2026-02', now)).toEqual({ totalDays: 28, elapsedDays: 28 });
    expect(monthPacing('2026-05', now)).toEqual({ totalDays: 31, elapsedDays: 15 });
    expect(monthPacing('2026-06', now)).toEqual({ totalDays: 30, elapsedDays: 0 });
  });

  it('pacingMonthKey pads a short month and falls back to the current month', () => {
    const now = new Date(2026, 4, 15);
    expect(pacingMonthKey('2026-2', now)).toBe('2026-02');
    expect(pacingMonthKey('', now)).toBe('2026-05');
    expect(pacingMonthKey('2026-13', now)).toBe('2026-05');
    expect(pacingMonthKey('2026-02-01', now)).toBe('2026-05');
  });

  it('pacingMonthKey falls back to the Riyadh month, not the device month', () => {
    // 22:30 UTC on 31 Oct is already 1 Nov in Riyadh.
    withDeviceTimeZone('America/Los_Angeles', () => {
      expect(pacingMonthKey('', new Date('2026-10-31T22:30:00Z'))).toBe('2026-11');
      expect(pacingMonthKey(null, new Date('2026-10-31T20:30:00Z'))).toBe('2026-10');
    });
  });
});
