import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { performanceService } from '@services/performanceService';

import { useAuth } from '@app/providers/AuthContext';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { REALTIME_TABLES_DASHBOARD, useRealtimePostgresChanges } from '@shared/hooks/useRealtimePostgresChanges';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import {
  DashboardPerformanceHeader,
  type DashboardPerformanceTabKey,
} from '@modules/dashboard/components/DashboardPerformanceHeader';
import { DashboardPerformanceOverviewTab } from '@modules/dashboard/components/DashboardPerformanceOverviewTab';
import { DashboardRidersTab } from '@modules/dashboard/components/DashboardRidersTab';
import { DashboardWeeklyBestDaysCard } from '@modules/dashboard/components/DashboardWeeklyBestDaysCard';
import { DashboardRiderProfileModal } from '@modules/dashboard/components/DashboardRiderProfileModal';
import { exportExecutivePerformanceReport } from '@modules/dashboard/lib/executiveReportExport';
import { dashboardQueryKeys } from '@modules/dashboard/lib/queryKeys';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { toast } from '@shared/components/ui/sonner';
import { getErrorMessage } from '@services/serviceError';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';

const REALTIME_TABLES_PERFORMANCE_PAGE = [
  ...REALTIME_TABLES_DASHBOARD,
  'daily_orders',
  'employee_targets',
] as const;

const DASHBOARD_CACHE_FRESHNESS_MS = 5 * 60_000;
const MONTH_SCOPED_REALTIME_TABLES = new Set(['app_targets', 'daily_orders', 'employee_targets']);

const isDashboardTab = (value: string | null): value is DashboardPerformanceTabKey =>
  value === 'overview' || value === 'riders' || value === 'timeline';

export default function DashboardPerformancePage() {
  const { user } = useAuth();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { selectedMonth: currentMonth } = useTemporalContext();
  const { projectName } = useSystemSettings();
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  const { tab, onTabChange } = useUrlTab(isDashboardTab, 'overview', { replace: false });
  const [selectedRiderId, setSelectedRiderId] = useState<string | null>(null);

  useRealtimePostgresChanges(
    'performance-dashboard-realtime',
    REALTIME_TABLES_PERFORMANCE_PAGE,
    () => {
      if (!user?.id) return;
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.performance(uid, currentMonth) });
    },
    {
      shouldHandle: (change) => {
        if (!MONTH_SCOPED_REALTIME_TABLES.has(change.table)) return true;
        if (change.eventType === 'DELETE') return true;
        const changedMonth = change.new.month_year ?? change.old.month_year;
        const changedDate = change.new.date ?? change.old.date;
        return changedMonth === currentMonth
          || (typeof changedDate === 'string' && changedDate.startsWith(currentMonth));
      },
    },
  );

  const dashboardQuery = useQuery({
    queryKey: dashboardQueryKeys.performance(uid, currentMonth),
    enabled,
    staleTime: DASHBOARD_CACHE_FRESHNESS_MS,
    refetchOnWindowFocus: false,
    queryFn: () => performanceService.getDashboard(currentMonth),
  });

  const exportExecutiveReport = async () => {
    if (!dashboardQuery.data) return;
    try {
      await exportExecutivePerformanceReport(dashboardQuery.data, projectName);
      toast.success(t('executiveReportExported'));
    } catch (error) {
      toast.error(getErrorMessage(error, t('executiveReportExportFailed')));
    }
  };

  const dashboard = dashboardQuery.data ?? null;

  return (
    <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
      <DashboardPerformanceHeader
        onExportReport={dashboard ? exportExecutiveReport : undefined}
      />

      {dashboardQuery.isError ? (
        <QueryErrorRetry
          error={dashboardQuery.error}
          onRetry={() => { dashboardQuery.refetch(); }}
          isFetching={dashboardQuery.isFetching}
          title={t('performanceDashboardLoadError')}
          hint={t('performanceDashboardLoadHint')}
        />
      ) : (
        <Tabs value={tab} onValueChange={onTabChange} className="space-y-4">
          <TabsList aria-label={t('dashTabsLabel')} className="w-full sm:w-fit">
            <TabsTrigger value="overview" className="flex-1 sm:flex-initial">
              {t('dashTabOverview')}
            </TabsTrigger>
            <TabsTrigger value="riders" className="flex-1 sm:flex-initial">
              {t('dashTabRiders')}
            </TabsTrigger>
            <TabsTrigger value="timeline" className="flex-1 sm:flex-initial">
              {t('dashTabTimeline')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-0">
            <DashboardPerformanceOverviewTab
              loading={dashboardQuery.isLoading}
              dashboard={dashboard}
              onRiderClick={setSelectedRiderId}
            />
          </TabsContent>

          <TabsContent value="riders" className="mt-0">
            <DashboardRidersTab
              loading={dashboardQuery.isLoading}
              dashboard={dashboard}
              onRiderClick={setSelectedRiderId}
            />
          </TabsContent>

          <TabsContent value="timeline" className="mt-0">
            <DashboardWeeklyBestDaysCard
              dailyTrend={dashboard?.dailyTrend ?? []}
              loading={dashboardQuery.isLoading}
            />
          </TabsContent>
        </Tabs>
      )}

      <DashboardRiderProfileModal riderId={selectedRiderId} onClose={() => setSelectedRiderId(null)} />
    </div>
  );
}
