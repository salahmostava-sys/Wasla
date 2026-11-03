import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';
const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    rpcMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));


import { performanceService } from './performanceService';

// Shape of `performance_dashboard_rpc` as built by the latest migration
// (20260722000000_optimize_dashboard_performance.sql). Note that the
// `row_to_json(...)` sections (monthComparison, weekComparison, topRiderToday,
// lowestRiderToday) are snake_case in SQL, while jsonb_build_object ones are camelCase.
const leaderboardRow = (i: number, overrides: Record<string, unknown> = {}) => ({
  employeeId: `e${i}`,
  employeeName: `Rider ${i}`,
  city: 'Cairo',
  totalOrders: 260 - i * 10,
  activeDays: 20,
  avgOrdersPerDay: 12.5,
  consistencyDays: 15,
  consistencyRatio: 0.75,
  bestDayOrders: 30,
  lastActiveDate: '2026-04-20',
  monthlyTargetOrders: 300,
  dailyTargetOrders: 10,
  targetAchievementPct: 80,
  rankPosition: i,
  prevTotalOrders: 200,
  prevActiveDays: 18,
  prevAvgOrdersPerDay: 11,
  growthPct: 10 - i,
  trendCode: 'up',
  ...overrides,
});

const realRpcPayload = (overrides: Record<string, unknown> = {}) => ({
  summary: {
    totalRiders: 3,
    activeRiders: 2,
    totalOrders: 520,
    avgOrdersPerRider: 260,
    monthYear: '2026-04',
    today: '2026-04-21',
    effectiveEndDate: '2026-04-21',
  },
  targets: { totalTargetOrders: 600, targetAchievementPct: 86.67 },
  performanceDistribution: { excellent: 1, good: 0, average: 1, weak: 0 },
  monthComparison: {
    current_orders: 520,
    previous_orders: 400,
    current_active_days: 40,
    previous_active_days: 36,
  },
  weekComparison: { current_orders: 150, previous_orders: 100 },
  riderLeaderboard: [leaderboardRow(1), leaderboardRow(2), leaderboardRow(3, { city: null, lastActiveDate: null })],
  topRiderToday: { employee_id: 'e1', employee_name: 'Rider 1', total_orders: 31, top_rank: 1, low_rank: 2 },
  lowestRiderToday: { employee_id: 'e2', employee_name: 'Rider 2', total_orders: 9, top_rank: 2, low_rank: 1 },
  appComparison: [
    {
      appId: 'a1',
      appName: 'Talabat',
      brandColor: '#ff5a00',
      textColor: '#ffffff',
      totalOrders: 300,
      riderCount: 2,
      targetOrders: 400,
      previousOrders: 200,
      growthPct: 50,
      targetAchievementPct: 75,
    },
  ],
  ordersByCity: [{ city: 'Cairo', orders: 520 }],
  dailyTrend: [{ date: '2026-04-20', orders: 250 }],
  monthlyTrend: [
    { monthYear: '2026-03', totalOrders: 400, activeRiders: 2, avgOrdersPerRider: 200 },
    { monthYear: '2026-02', totalOrders: 0, activeRiders: 0, avgOrdersPerRider: null },
  ],
  alerts: [
    {
      employeeId: 'e3',
      employeeName: 'Rider 3',
      alertType: 'declining',
      severity: 'high',
      totalOrders: 230,
      activeDays: 20,
      growthPct: -25,
      lastActiveDate: null,
      targetAchievementPct: 70,
      consistencyRatio: 0.4,
    },
  ],
  ...overrides,
});

describe('performanceService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
  });

  describe('getDashboard', () => {
    it('maps the real rpc payload to the dashboard response', async () => {
      rpcMock.mockResolvedValueOnce({ data: realRpcPayload(), error: null });

      const result = await performanceService.getDashboard('2026-04');

      expect(rpcMock).toHaveBeenCalledWith('performance_dashboard_rpc', {
        p_month_year: '2026-04',
      });
      expect(result.monthYear).toBe('2026-04');
      expect(result.effectiveEndDate).toBe('2026-04-21');
      expect(result.leaderboardDate).toBe('2026-04-21');
      expect(result.summary.totalOrders).toBe(520);
      expect(result.summary.activeRiders).toBe(2);
      expect(result.summary.activeEmployees).toBe(3);
      expect(result.summary.topPerformerToday).toEqual({ employeeId: 'e1', employeeName: 'Rider 1', totalOrders: 31 });
      expect(result.summary.lowPerformerToday).toEqual({ employeeId: 'e2', employeeName: 'Rider 2', totalOrders: 9 });
      expect(result.comparison.month).toEqual({
        currentOrders: 520,
        previousOrders: 400,
        growthPct: 30,
        currentActiveDays: 40,
        previousActiveDays: 36,
        activeDaysDelta: 4,
      });
      expect(result.comparison.week).toEqual({ currentOrders: 150, previousOrders: 100, growthPct: 50 });
      expect(result.targets).toEqual({ totalTargetOrders: 600, targetAchievementPct: 86.67 });
      expect(result.distribution).toEqual({ excellent: 1, good: 0, average: 1, weak: 0 });
      expect(result.ordersByApp[0]).toMatchObject({ appId: 'a1', orders: 300, riders: 2, targetOrders: 400, previousOrders: 200 });
      expect(result.ordersByCity).toEqual([{ city: 'Cairo', orders: 520 }]);
      expect(result.dailyTrend).toEqual([{ date: '2026-04-20', orders: 250 }]);
      expect(result.monthlyTrend[1]).toEqual({ monthYear: '2026-02', totalOrders: 0, activeRiders: 0, avgOrdersPerRider: 0 });
      expect(result.rankings.topPerformers[0]).toMatchObject({ employeeId: 'e1', city: 'Cairo', rank: 1, trendCode: 'up' });
      expect(result.rankings.topPerformers[2]).toMatchObject({ employeeId: 'e3', city: null });
      expect(result.alerts[0]).toMatchObject({ employeeId: 'e3', alertType: 'declining', severity: 'high', lastActiveDate: null });
    });

    it('an empty month (no riders, no rows) is a valid empty dashboard', async () => {
      rpcMock.mockResolvedValueOnce({
        data: realRpcPayload({
          summary: { totalRiders: 0, activeRiders: 0, totalOrders: 0, avgOrdersPerRider: 0, monthYear: '2026-04', today: '2026-04-21', effectiveEndDate: '2026-04-21' },
          performanceDistribution: { excellent: 0, good: 0, average: 0, weak: 0 },
          monthComparison: { current_orders: 0, previous_orders: 0, current_active_days: 0, previous_active_days: 0 },
          weekComparison: { current_orders: 0, previous_orders: 0 },
          riderLeaderboard: [],
          topRiderToday: null,
          lowestRiderToday: null,
          appComparison: [],
          ordersByCity: [],
          dailyTrend: [],
          alerts: [],
        }),
        error: null,
      });

      const result = await performanceService.getDashboard('2026-04');

      expect(result.summary.totalOrders).toBe(0);
      expect(result.summary.topPerformerToday).toBeNull();
      expect(result.summary.topPerformerMonth).toBeNull();
      expect(result.rankings.topPerformers).toEqual([]);
    });

    it('mismatched RPC shape is an error, not an empty dashboard', async () => {
      rpcMock.mockResolvedValueOnce({
        data: { monthYear: '2026-04', summary: { totalOrders: 520 } },
        error: null,
      });

      await expect(performanceService.getDashboard('2026-04')).rejects.toThrow();
    });

    it('a null rpc payload is an error, not an empty dashboard', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: null });

      await expect(performanceService.getDashboard('2026-04')).rejects.toThrow();
    });

    it('lowPerformerMonth is the lowest rider of the month, not the 20th best', async () => {
      const riderLeaderboard = Array.from({ length: 25 }, (_, i) => leaderboardRow(i + 1, { totalOrders: 250 - i * 10 }));
      rpcMock.mockResolvedValueOnce({ data: realRpcPayload({ riderLeaderboard }), error: null });

      const result = await performanceService.getDashboard('2026-04');

      expect(result.summary.topPerformerMonth?.employeeId).toBe('e1');
      expect(result.summary.lowPerformerMonth?.employeeId).toBe('e25');
    });

    it('throws on error', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: new Error('dash error') });
      await expect(performanceService.getDashboard('2026-04')).rejects.toThrow('dash error');
    });
  });

  describe('getRiderProfile', () => {
    it('returns profile payload', async () => {
      rpcMock.mockResolvedValueOnce({ data: { monthYear: '2026-04' }, error: null });
      const res = await performanceService.getRiderProfile('u1', '2026-04');
      expect(res.monthYear).toBe('2026-04');
    });
    it('throws on error', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: new Error('prof error') });
      await expect(performanceService.getRiderProfile('u1', '2026-04')).rejects.toThrow('prof error');
    });
  });

  describe('upsertEmployeeTarget', () => {
    it('upserts target', async () => {
      tableResults.employee_targets = { data: { id: 't1' }, error: null };
      const res = await performanceService.upsertEmployeeTarget({ employeeId: 'u1', monthYear: '2026-04', monthlyTargetOrders: 10, dailyTargetOrders: 1 });
      expect(res.id).toBe('t1');
    });
    it('throws on error', async () => {
      tableResults.employee_targets = { data: null, error: new Error('target error') };
      await expect(performanceService.upsertEmployeeTarget({ employeeId: 'u1', monthYear: '2026-04', monthlyTargetOrders: 10, dailyTargetOrders: 1 })).rejects.toThrow('target error');
    });
  });

  describe('getImportHistory', () => {
    it('returns data', async () => {
      tableResults.order_import_batches = { data: [{ id: 'b1' }], error: null };
      const res = await performanceService.getImportHistory('2026-04');
      expect(res).toHaveLength(1);
    });

    it('throws when import history query fails', async () => {
      tableResults.order_import_batches = {
        data: null,
        error: new Error('history down'),
      };

      await expect(performanceService.getImportHistory('2026-04')).rejects.toThrow('history down');
    });

    it('returns empty array if error includes order_import_batches (schema issue)', async () => {
      tableResults.order_import_batches = {
        data: null,
        error: new Error('Could not find table order_import_batches'),
      };
      const res = await performanceService.getImportHistory('2026-04');
      expect(res).toEqual([]);
    });
  });

  describe('deleteImportBatch', () => {
    it('deletes successfully', async () => {
      tableResults.order_import_batches = { data: null, error: null };
      await performanceService.deleteImportBatch('b1');
      expect(fromMock).toHaveBeenCalledWith('order_import_batches');
    });
    it('throws on error', async () => {
      tableResults.order_import_batches = { data: null, error: new Error('del err') };
      await expect(performanceService.deleteImportBatch('b1')).rejects.toThrow('del err');
    });
  });

  describe('captureSalaryMonthSnapshot', () => {
    it('captures salary month snapshot', async () => {
      rpcMock.mockResolvedValueOnce({
        data: { month_year: '2026-04', records_count: 3 },
        error: null,
      });

      const result = await performanceService.captureSalaryMonthSnapshot('2026-04');

      expect(rpcMock).toHaveBeenCalledWith('capture_salary_month_snapshot', {
        p_month_year: '2026-04',
      });
      expect(result).toEqual({ month_year: '2026-04', records_count: 3 });
    });

    it('throws on error', async () => {
      rpcMock.mockResolvedValueOnce({ data: null, error: new Error('snap err') });
      await expect(performanceService.captureSalaryMonthSnapshot('2026-04')).rejects.toThrow('snap err');
    });
  });
});
