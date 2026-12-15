import { supabase } from '@services/supabase/client';
import { z } from 'zod';
import { logError } from '@shared/lib/logger';
import { toServiceError } from '@services/serviceError';

export type PerformanceTrendCode = 'up' | 'down' | 'stable';
export type PerformanceAlertType =
  | 'declining'
  | 'inactive_recently'
  | 'below_target'
  | 'low_consistency';

export type PerformanceSeverity = 'high' | 'medium' | 'low';

export interface PerformanceRankingEntry {
  employeeId: string;
  employeeName: string;
  city: string | null;
  totalOrders: number;
  activeDays: number;
  avgOrdersPerDay: number;
  consistencyRatio: number;
  growthPct: number;
  targetAchievementPct: number;
  rank: number;
  trendCode: PerformanceTrendCode;
}

export interface PerformanceAlert {
  employeeId?: string;
  employeeName?: string;
  alertType: PerformanceAlertType;
  severity: PerformanceSeverity;
  totalOrders?: number;
  activeDays?: number;
  growthPct?: number;
  lastActiveDate?: string | null;
  targetAchievementPct?: number;
  consistencyRatio?: number;
}

export interface PerformanceDashboardResponse {
  monthYear: string;
  effectiveEndDate: string;
  leaderboardDate: string;
  summary: {
    totalOrders: number;
    activeRiders: number;
    activeEmployees: number;
    avgOrdersPerRider: number;
    topPerformerToday: { employeeId: string; employeeName: string; totalOrders: number } | null;
    lowPerformerToday: { employeeId: string; employeeName: string; totalOrders: number } | null;
    topPerformerMonth: { employeeId: string; employeeName: string; totalOrders: number; rank: number } | null;
    lowPerformerMonth: { employeeId: string; employeeName: string; totalOrders: number } | null;
  };
  comparison: {
    month: {
      currentOrders: number;
      previousOrders: number;
      growthPct: number;
      currentActiveDays: number;
      previousActiveDays: number;
      activeDaysDelta: number;
    };
    week: {
      currentOrders: number;
      previousOrders: number;
      growthPct: number;
    };
  };
  targets: {
    totalTargetOrders: number;
    targetAchievementPct: number;
  };
  distribution: {
    excellent: number;
    good: number;
    average: number;
    weak: number;
  };
  ordersByApp: Array<{
    appId: string;
    appName: string;
    brandColor: string;
    textColor: string;
    orders: number;
    riders: number;
    targetOrders: number;
    targetAchievementPct: number;
    previousOrders: number;
    growthPct: number;
  }>;
  ordersByCity: Array<{
    city: string;
    orders: number;
  }>;
  dailyTrend: Array<{
    date: string;
    orders: number;
  }>;
  monthlyTrend: Array<{
    monthYear: string;
    totalOrders: number;
    activeRiders: number;
    avgOrdersPerRider: number;
  }>;
  rankings: {
    topPerformers: PerformanceRankingEntry[];
    lowPerformers: PerformanceRankingEntry[];
    mostImproved: PerformanceRankingEntry[];
    mostDeclined: PerformanceRankingEntry[];
  };
  alerts: PerformanceAlert[];
}

export interface RiderProfilePerformanceResponse {
  monthYear: string;
  effectiveEndDate: string;
  employee: {
    employeeId: string;
    employeeName: string;
    phone?: string | null;
    city?: string | null;
    joinDate?: string | null;
  } | null;
  summary: {
    totalOrders: number;
    avgOrdersPerDay: number;
    activeDays: number;
    consistencyRatio: number;
    monthlyTargetOrders: number;
    dailyTargetOrders: number;
    targetAchievementPct: number;
    rank: number;
    rankOutOf: number;
    lastActiveDate?: string | null;
  };
  comparison: {
    month: {
      currentOrders: number;
      previousOrders: number;
      growthPct: number;
      currentAvgOrdersPerDay: number;
      previousAvgOrdersPerDay: number;
      avgGrowthPct: number;
      currentActiveDays: number;
      previousActiveDays: number;
      activeDaysDelta: number;
    };
    week: {
      currentOrders: number;
      previousOrders: number;
      growthPct: number;
    };
  };
  platforms: Array<{
    appId: string;
    appName: string;
    brandColor: string;
    status: string;
  }>;
  platformBreakdown: Array<{
    appId: string;
    appName: string;
    brandColor: string;
    orders: number;
  }>;
  recentDailyOrders: Array<{
    date: string;
    orders: number;
  }>;
  lastThreeMonths: Array<{
    monthYear: string;
    totalOrders: number;
    avgOrdersPerDay: number;
    activeDays: number;
    consistencyRatio: number;
    targetAchievementPct: number;
  }>;
  trend: {
    trendCode: PerformanceTrendCode;
    judgmentCode:
      | 'inactive'
      | 'excellent_stable'
      | 'declining'
      | 'below_target'
      | 'stable'
      | 'average';
  };
  alerts: Array<{
    alertType: PerformanceAlertType;
    severity: PerformanceSeverity;
  }>;
  salary:
    | {
        baseSalary: number;
        allowances: number;
        attendanceDeduction: number;
        advanceDeduction: number;
        externalDeduction: number;
        manualDeduction: number;
        netSalary: number;
        isApproved: boolean;
        paymentMethod?: string | null;
      }
    | null;
}

export interface OrderImportBatch {
  id: string;
  month_year: string;
  source_type: 'manual' | 'excel' | 'api';
  file_name: string | null;
  status: 'pending' | 'completed' | 'failed';
  total_rows: number;
  imported_rows: number;
  skipped_rows: number;
  error_count: number;
  error_summary: Array<{ row?: number; reason: string; details?: string }> | null;
  started_at: string;
  completed_at: string | null;
}

// ─── RPC Response Contract ───────────────────────────────────────────────────
// Mirrors EXACTLY what `performance_dashboard_rpc` returns today (latest body:
// supabase/migrations/20260722000000_optimize_dashboard_performance.sql, exposed
// through the invoker wrapper from 20260726001000). Keys built with
// jsonb_build_object are camelCase; sections built with row_to_json(<cte>)
// (monthComparison, weekComparison, topRiderToday, lowestRiderToday) are
// snake_case because they carry the CTE column names. Unused keys are stripped.
// Nullable only where the SQL can really yield NULL.

const rpcNumber = z.number();

const RpcLeaderboardEntrySchema = z.object({
  employeeId: z.string(),
  employeeName: z.string(),
  city: z.string().nullable(), // employees.city is nullable
  totalOrders: rpcNumber,
  activeDays: rpcNumber,
  avgOrdersPerDay: rpcNumber.nullable(), // ROUND(x / NULLIF(active_days, 0))
  consistencyRatio: rpcNumber.nullable(), // ROUND(x / NULLIF(active_days, 0))
  growthPct: rpcNumber,
  targetAchievementPct: rpcNumber,
  rankPosition: rpcNumber,
  trendCode: z.enum(['up', 'down', 'stable']),
});

const RpcRiderTodaySchema = z
  .object({
    employee_id: z.string(),
    employee_name: z.string(),
    total_orders: rpcNumber,
  })
  .nullable(); // scalar subquery returns NULL when no rider has orders

const RpcAlertSchema = z.object({
  employeeId: z.string(),
  employeeName: z.string(),
  alertType: z.enum(['declining', 'inactive_recently', 'below_target', 'low_consistency']),
  severity: z.enum(['high', 'medium']),
  totalOrders: rpcNumber,
  activeDays: rpcNumber,
  growthPct: rpcNumber,
  lastActiveDate: z.string().nullable(), // v_rider_monthly_performance.last_active_date
  targetAchievementPct: rpcNumber,
  consistencyRatio: rpcNumber.nullable(),
});

const PerformanceRpcSchema = z.object({
  summary: z.object({
    totalRiders: rpcNumber,
    activeRiders: rpcNumber,
    totalOrders: rpcNumber,
    avgOrdersPerRider: rpcNumber,
    monthYear: z.string(),
    today: z.string(),
    effectiveEndDate: z.string(),
  }),
  targets: z.object({ totalTargetOrders: rpcNumber, targetAchievementPct: rpcNumber }),
  performanceDistribution: z.object({
    excellent: rpcNumber,
    good: rpcNumber,
    average: rpcNumber,
    weak: rpcNumber,
  }),
  monthComparison: z.object({
    current_orders: rpcNumber,
    previous_orders: rpcNumber,
    current_active_days: rpcNumber,
    previous_active_days: rpcNumber,
  }),
  weekComparison: z.object({ current_orders: rpcNumber, previous_orders: rpcNumber }),
  riderLeaderboard: z.array(RpcLeaderboardEntrySchema),
  topRiderToday: RpcRiderTodaySchema,
  lowestRiderToday: RpcRiderTodaySchema,
  appComparison: z.array(
    z.object({
      appId: z.string(),
      appName: z.string(),
      brandColor: z.string(),
      textColor: z.string(),
      totalOrders: rpcNumber,
      riderCount: rpcNumber,
      targetOrders: rpcNumber,
      previousOrders: rpcNumber,
      growthPct: rpcNumber,
      targetAchievementPct: rpcNumber,
    }),
  ),
  ordersByCity: z.array(z.object({ city: z.string(), orders: rpcNumber })),
  dailyTrend: z.array(z.object({ date: z.string(), orders: rpcNumber })),
  monthlyTrend: z.array(
    z.object({
      monthYear: z.string(),
      totalOrders: rpcNumber,
      activeRiders: rpcNumber,
      avgOrdersPerRider: rpcNumber.nullable(), // ROUND(x / NULLIF(active_riders, 0))
    }),
  ),
  alerts: z.array(RpcAlertSchema),
});

type PerformanceRpc = z.infer<typeof PerformanceRpcSchema>;
type RpcLeaderboardEntry = z.infer<typeof RpcLeaderboardEntrySchema>;

function mapRpcToDashboardResponse(raw: unknown): PerformanceDashboardResponse {
  const parsed = PerformanceRpcSchema.safeParse(raw);
  if (!parsed.success) {
    logError('[Performance] RPC shape mismatch', parsed.error);
    throw toServiceError(
      new Error('performance_dashboard_rpc returned an unexpected response shape'),
      'performanceService.getDashboard',
    );
  }
  return buildDashboardResponse(parsed.data);
}

function buildDashboardResponse(rpc: PerformanceRpc): PerformanceDashboardResponse {
  const leaderboard = rpc.riderLeaderboard;

  const mapEntry = (entry: RpcLeaderboardEntry): PerformanceRankingEntry => ({
    employeeId: entry.employeeId,
    employeeName: entry.employeeName,
    city: entry.city,
    totalOrders: entry.totalOrders,
    activeDays: entry.activeDays,
    avgOrdersPerDay: entry.avgOrdersPerDay ?? 0,
    consistencyRatio: entry.consistencyRatio ?? 0,
    growthPct: entry.growthPct,
    targetAchievementPct: entry.targetAchievementPct,
    rank: entry.rankPosition,
    trendCode: entry.trendCode,
  });

  const sorted = [...leaderboard].sort((a, b) => b.totalOrders - a.totalOrders);
  const topPerformers = sorted.slice(0, 20).map(mapEntry);
  const lowPerformers = [...sorted].reverse().slice(0, 20).map(mapEntry);
  const mostImproved = [...leaderboard].sort((a, b) => b.growthPct - a.growthPct).slice(0, 10).map(mapEntry);
  const mostDeclined = [...leaderboard].sort((a, b) => a.growthPct - b.growthPct).slice(0, 10).map(mapEntry);

  const mc = rpc.monthComparison;
  const wc = rpc.weekComparison;
  const toToday = (r: PerformanceRpc['topRiderToday']) =>
    r ? { employeeId: r.employee_id, employeeName: r.employee_name, totalOrders: r.total_orders } : null;
  const topRiderMonth = topPerformers[0] ?? null;
  const lowRiderMonth = lowPerformers[0] ?? null;

  return {
    monthYear: rpc.summary.monthYear,
    effectiveEndDate: rpc.summary.effectiveEndDate,
    leaderboardDate: rpc.summary.today,
    summary: {
      totalOrders: rpc.summary.totalOrders,
      activeRiders: rpc.summary.activeRiders,
      activeEmployees: rpc.summary.totalRiders,
      avgOrdersPerRider: rpc.summary.avgOrdersPerRider,
      topPerformerToday: toToday(rpc.topRiderToday),
      lowPerformerToday: toToday(rpc.lowestRiderToday),
      topPerformerMonth: topRiderMonth
        ? {
            employeeId: topRiderMonth.employeeId,
            employeeName: topRiderMonth.employeeName,
            totalOrders: topRiderMonth.totalOrders,
            rank: topRiderMonth.rank,
          }
        : null,
      lowPerformerMonth: lowRiderMonth
        ? {
            employeeId: lowRiderMonth.employeeId,
            employeeName: lowRiderMonth.employeeName,
            totalOrders: lowRiderMonth.totalOrders,
          }
        : null,
    },
    comparison: {
      month: {
        currentOrders: mc.current_orders,
        previousOrders: mc.previous_orders,
        growthPct:
          mc.previous_orders > 0
            ? Math.round(((mc.current_orders - mc.previous_orders) / mc.previous_orders) * 1000) / 10
            : 0,
        currentActiveDays: mc.current_active_days,
        previousActiveDays: mc.previous_active_days,
        activeDaysDelta: mc.current_active_days - mc.previous_active_days,
      },
      week: {
        currentOrders: wc.current_orders,
        previousOrders: wc.previous_orders,
        growthPct:
          wc.previous_orders > 0
            ? Math.round(((wc.current_orders - wc.previous_orders) / wc.previous_orders) * 1000) / 10
            : 0,
      },
    },
    targets: {
      totalTargetOrders: rpc.targets.totalTargetOrders,
      targetAchievementPct: rpc.targets.targetAchievementPct,
    },
    distribution: { ...rpc.performanceDistribution },
    ordersByApp: rpc.appComparison.map((ac) => ({
      appId: ac.appId,
      appName: ac.appName,
      brandColor: ac.brandColor,
      textColor: ac.textColor,
      orders: ac.totalOrders,
      riders: ac.riderCount,
      targetOrders: ac.targetOrders,
      targetAchievementPct: ac.targetAchievementPct,
      previousOrders: ac.previousOrders,
      growthPct: ac.growthPct,
    })),
    ordersByCity: rpc.ordersByCity,
    dailyTrend: rpc.dailyTrend,
    monthlyTrend: rpc.monthlyTrend.map((m) => ({ ...m, avgOrdersPerRider: m.avgOrdersPerRider ?? 0 })),
    rankings: { topPerformers, lowPerformers, mostImproved, mostDeclined },
    alerts: rpc.alerts.map((a) => ({ ...a, consistencyRatio: a.consistencyRatio ?? undefined })),
  };
}

// ─── Service ─────────────────────────────────────────────────────────────────

function isMissingImportHistory(error: { code: string; message: string }) {
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /could not find.*order_import_batches|relation.*order_import_batches.*does not exist/i.test(error.message ?? '')
  );
}

export const performanceService = {

  getDashboard: async (monthYear: string): Promise<PerformanceDashboardResponse> => {
    const { data, error } = await supabase.rpc('performance_dashboard_rpc', {
      p_month_year: monthYear,
    });

    if (error) {
      throw toServiceError(error, 'performanceService.getDashboard');
    }

    return mapRpcToDashboardResponse(data);
  },

  getRiderProfile: async (
    employeeId: string,
    monthYear: string,
  ): Promise<RiderProfilePerformanceResponse> => {
    const { data, error } = await supabase.rpc('rider_profile_performance_rpc', {
      p_employee_id: employeeId,
      p_month_year: monthYear,
    });

    if (error) {
      throw toServiceError(error, 'performanceService.getRiderProfile');
    }

    return (data ?? {}) as unknown as RiderProfilePerformanceResponse;
  },

  upsertEmployeeTarget: async (params: {
    employeeId: string;
    monthYear: string;
    monthlyTargetOrders: number;
    dailyTargetOrders: number;
  }) => {
    const { data, error } = await supabase
      .from('employee_targets')
      .upsert(
        {
          employee_id: params.employeeId,
          month_year: params.monthYear,
          monthly_target_orders: params.monthlyTargetOrders,
          daily_target_orders: params.dailyTargetOrders,
        },
        { onConflict: 'employee_id,month_year' },
      )
      .select()
      .single();

    if (error) {
      throw toServiceError(error, 'performanceService.upsertEmployeeTarget');
    }

    return data;
  },

  getEmployeeTargets: async (monthYear: string) => {
    const { data, error } = await supabase
      .from('employee_targets')
      .select('employee_id, monthly_target_orders')
      .eq('month_year', monthYear);

    if (error) {
      throw toServiceError(error, 'performanceService.getEmployeeTargets');
    }

    return data ?? [];
  },

  getImportHistory: async (monthYear: string): Promise<OrderImportBatch[]> => {
    const { data, error } = await supabase
      .from('order_import_batches')
      .select(
        'id, month_year, source_type, file_name, status, total_rows, imported_rows, skipped_rows, error_count, error_summary, started_at, completed_at',
      )
      .eq('month_year', monthYear)
      .order('started_at', { ascending: false })
      .limit(8);

    if (error) {
      if (isMissingImportHistory(error)) return [];
      throw toServiceError(error, 'performanceService.getImportHistory');
    }

    return (data ?? []) as OrderImportBatch[];
  },

  deleteImportBatch: async (batchId: string) => {
    const { error } = await supabase
      .from('order_import_batches')
      .delete()
      .eq('id', batchId);

    if (error) {
      throw toServiceError(error, 'performanceService.deleteImportBatch');
    }
  },

  captureSalaryMonthSnapshot: async (monthYear: string) => {
    const { data, error } = await supabase.rpc('capture_salary_month_snapshot', {
      p_month_year: monthYear,
    });

    if (error) {
      throw toServiceError(error, 'performanceService.captureSalaryMonthSnapshot');
    }

    return data;
  },
};
