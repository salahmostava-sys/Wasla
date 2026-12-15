/**
 * useSalaryData — Two-phase data loading for the salaries page.
 *
 * ── Phase 1 (fast, ~1-2s) ─────────────────────────────────────────────────
 * Fetches all non-RPC data in parallel (employees, orders, apps, advances…).
 *
 * ── Phase 2 (slow, background, ~2-3s) ────────────────────────────────────
 * Calls the salary-engine preview API in parallel with Phase 1 (it only
 * needs the month). When it finishes, fullDataQuery rebuilds rows with it.
 *
 * ── fullDataQuery ─────────────────────────────────────────────────────────
 * Merges phase1 + phase2 data into PreparedSalaryState (rows, schemes, rules).
 * Runs once after phase1 (already with preview if it landed first), and once
 * more only if phase2 finishes after phase1.
 * prepareSalaryState is heavy — we avoid calling it more than necessary.
 *
 * ── Month-switch behaviour ────────────────────────────────────────────────
 * - isLoading = true while phase1 is in-flight (first load or new month).
 * - isShowingPlaceholder = true only when phase1 is loading AND the page
 *   has already shown data before (i.e. not the very first load).
 *   This prevents the amber banner from flashing on initial page open.
 * - No keepPreviousData — avoids isPlaceholderData blocking bugs.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { useAuth } from '@app/providers/AuthContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { isValidSalaryMonthYear } from '@shared/lib/salaryValidation';
import { defaultQueryRetry } from '@shared/lib/query';
import { salaryDataService } from '@services/salaryDataService';
import { prepareSalaryState, loadSalaryPreparationData } from '@modules/salaries/lib/salaryDomain';
import { useRealtimePostgresChanges } from '@shared/hooks/useRealtimePostgresChanges';
import type { SalaryBaseContextData, PreparedSalaryState } from '@modules/salaries/types/salary.types';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import { tl } from '@app/i18n/literals';

interface UseSalaryDataParams {
  selectedMonth: string;
  salariesDraftKey: string;
}

export interface SalaryDataResult extends PreparedSalaryState {
  /** True while Phase 1 is loading (table not ready) */
  isLoading: boolean;
  hasHydratedData: boolean;
  /**
   * True when switching months and Phase 1 is in-flight,
   * but only after the very first load has completed.
   * Used to show the amber banner on month-switch (not on initial open).
   */
  isShowingPlaceholder: boolean;
  /** True while the preview API or fullDataQuery rebuild is in-flight */
  isRefreshingPreview: boolean;
  error: Error | null;
  previewBackendError: string | null;
}

const PHASE1_TIMEOUT_MS = 45_000;

const EMPTY_STATE: PreparedSalaryState = {
  appNameToId: {},
  rulesMap: {},
  appsWithoutPricingRules: [],
  appsWithoutScheme: [],
  builtEmpPlatformScheme: {},
  hydratedRows: [],
};

export function useSalaryData({ selectedMonth, salariesDraftKey }: UseSalaryDataParams): SalaryDataResult {
  const { user } = useAuth();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();

  const isQueryEnabled = enabled && isValidSalaryMonthYear(selectedMonth) && !!user?.id;

  // Track whether we've ever finished loading (to distinguish first-load from month-switch)
  const hasEverLoadedRef = useRef(false);

  // ── Query keys ────────────────────────────────────────────────────────────
  const phase1Key = useMemo(
    () => salaryQueryKeys.context(uid, selectedMonth),
    [uid, selectedMonth],
  );
  const phase2Key = useMemo(
    () => salaryQueryKeys.preview(uid, selectedMonth),
    [uid, selectedMonth],
  );

  // ── Phase 1: fetch all non-RPC data ──────────────────────────────────────
  const phase1 = useQuery({
    queryKey: phase1Key,
    enabled: isQueryEnabled,
    staleTime: 5 * 60_000,
    retry: defaultQueryRetry,
    structuralSharing: false,
    queryFn: async () => {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('انتهت مهلة تحميل بيانات الرواتب. حاول مرة أخرى.')),
          PHASE1_TIMEOUT_MS,
        );
      });
      try {
        return await Promise.race([
          salaryDataService.getMonthlyContext(selectedMonth),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }
    },
  });

  // Salary context already contains every monthly order; reuse its employee IDs.
  const activeEmployeeIdsInMonth = useMemo(
    () => phase1.data ? new Set(phase1.data.orders.map((row) => row.employee_id)) : undefined,
    [phase1.data],
  );

  // ── Phase 2: preview API — runs in parallel with phase1 ──────────────────
  // The preview RPC only needs selectedMonth (never phase1 data), so it is not
  // gated on phase1. When it lands before phase1, fullDataQuery builds once.
  const phase2 = useQuery({
    queryKey: phase2Key,
    enabled: isQueryEnabled,
    staleTime: 5 * 60_000,
    retry: 1,
    structuralSharing: false,
    queryFn: async () => {
      let previewData: Awaited<ReturnType<typeof salaryDataService.getSalaryPreviewForMonth>> = [];
      let previewBackendError: string | null = null;
      try {
        previewData = await salaryDataService.getSalaryPreviewForMonth(selectedMonth);
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const normalized = raw.startsWith('PREVIEW_BACKEND:')
          ? raw.replaceAll('PREVIEW_BACKEND:', '').trim()
          : raw;
        previewBackendError = normalized || tl('تعذر تحميل معاينة الرواتب من الخادم');
      }
      return { previewData: previewData || [], previewBackendError };
    },
  });

  // ── Full state: build rows from phase1 + (optionally) phase2 ─────────────
  // Runs once after phase1 (with preview if phase2 already landed, else []).
  // Runs again only if phase2 finishes after phase1.
  // prepareSalaryState is CPU-heavy — we avoid extra runs by tracking
  // phase2.dataUpdatedAt instead of depending on the previewData array itself.
  const fullDataKey = useMemo(
    () => salaryQueryKeys.fullData({
      uid,
      month: selectedMonth,
      contextUpdatedAt: phase1.dataUpdatedAt,
      previewUpdatedAt: phase2.dataUpdatedAt,
      activeEmployeeIds: activeEmployeeIdsInMonth,
    }),
    [uid, selectedMonth, phase1.dataUpdatedAt, phase2.dataUpdatedAt, activeEmployeeIdsInMonth],
  );

  const fullDataQuery = useQuery<PreparedSalaryState, Error>({
    queryKey: fullDataKey,
    enabled: isQueryEnabled && phase1.isSuccess,
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000, // keep in memory 5 min after unmount
    retry: false,
    structuralSharing: false,
    queryFn: async () => {
      const monthlyContext = phase1.data;
      if (!monthlyContext) {
        throw new Error('تعذر تجهيز بيانات الرواتب الأساسية');
      }
      // Use current phase2 data if available, otherwise empty (phase1-only pass)
      const previewData = phase2.data?.previewData ?? [];

      const salaryBaseContext: SalaryBaseContextData = {
        monthlyContext,
        previewData,
      };

      // Preview rebuilds reuse these inputs; a context refresh creates a new key.
      const preparationData = await queryClient.fetchQuery({
        queryKey: salaryQueryKeys.preparation(uid, selectedMonth, phase1.dataUpdatedAt),
        queryFn: () => loadSalaryPreparationData(monthlyContext, selectedMonth),
        staleTime: Infinity,
        gcTime: 5 * 60_000,
        retry: false,
      });
      const result = await prepareSalaryState({
        preparationData,
        salaryBaseContext,
        selectedMonth,
        activeEmployeeIdsInMonth,
        salariesDraftKey,
      });

      // Mark that we've successfully loaded at least once
      hasEverLoadedRef.current = true;

      return result;
    },
  });

  const SYNC_TABLES = useMemo(() => ['daily_orders', 'daily_shifts', 'attendance'] as const, []);

  // ── Realtime: invalidate on monthly order or attendance changes ─────────
  // Debounced 2s — avoids rapid re-fetches when multiple rows change at once
  useRealtimePostgresChanges(
    `salaries-orders-sync-${uid}-${selectedMonth}`,
    SYNC_TABLES,
    () => {
      queryClient.invalidateQueries({ queryKey: phase1Key });
      queryClient.invalidateQueries({ queryKey: phase2Key });
    },
    {
      shouldHandle: (change) => {
        if (change.eventType === 'DELETE') return true;
        const orderDate = change.new.date ?? change.old.date;
        return typeof orderDate === 'string' && orderDate.startsWith(selectedMonth);
      },
    },
  );

  // ── Derived flags ─────────────────────────────────────────────────────────
  const isLoading = phase1.isLoading;

  // Show placeholder banner only on month-switch (not on very first page open)
  const isShowingPlaceholder = phase1.isLoading && hasEverLoadedRef.current;

  // Refreshing = after table is visible, phase2 or fullData rebuild in progress
  const isRefreshingPreview =
    phase1.isSuccess && (phase2.isLoading || fullDataQuery.isFetching);

  return {
    ...(fullDataQuery.data ?? EMPTY_STATE),
    previewBackendError: phase2.data?.previewBackendError ?? null,
    isLoading,
    hasHydratedData: fullDataQuery.data !== undefined,
    isShowingPlaceholder,
    isRefreshingPreview,
    error: phase1.error ? (phase1.error as Error) : null,
  };
}
