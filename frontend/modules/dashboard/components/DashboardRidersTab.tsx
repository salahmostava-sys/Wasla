import { useMemo } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { PerformanceDashboardResponse } from '@services/performanceService';
import {
  buildRiderProfiles,
  type RiderPerformanceProfile,
} from '@modules/dashboard/lib/performanceEngine';
import { DashboardFleetCommitmentCard } from './DashboardFleetCommitmentCard';
import { PerformanceDetailedTable } from './PerformanceDetailedTable';
import { Skeleton } from '@shared/components/ui/skeleton';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

function extractUniqueRiderProfiles(dashboard: PerformanceDashboardResponse): RiderPerformanceProfile[] {
  const entries = [
    ...dashboard.rankings.topPerformers,
    ...dashboard.rankings.lowPerformers,
    ...dashboard.rankings.mostImproved,
    ...dashboard.rankings.mostDeclined,
  ];
  const seen = new Set<string>();
  const uniqueEntries = entries.filter((entry) => {
    if (seen.has(entry.employeeId)) return false;
    seen.add(entry.employeeId);
    return true;
  });
  return buildRiderProfiles(uniqueEntries);
}

function hasNoRiderData(riderProfiles: RiderPerformanceProfile[], dashboard: PerformanceDashboardResponse): boolean {
  return riderProfiles.length === 0 && dashboard.summary.activeRiders === 0;
}

export function DashboardRidersTab(props: Readonly<{
  loading: boolean;
  dashboard: PerformanceDashboardResponse | null;
  onRiderClick?: (riderId: string) => void;
}>) {
  const { loading, dashboard, onRiderClick } = props;
  const { t } = useTranslation();

  const riderProfiles = useMemo(
    () => (dashboard ? extractUniqueRiderProfiles(dashboard) : []),
    [dashboard],
  );

  if (loading || !dashboard) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-56 rounded-xl bg-card shadow-card" />
        <Skeleton className="h-80 rounded-xl bg-card shadow-card" />
      </div>
    );
  }

  if (hasNoRiderData(riderProfiles, dashboard)) {
    return (
      <TableStatusPanel
        status="empty"
        icon={<Users aria-hidden className="size-5" />}
        title={t('dashNoRidersData')}
        description={t('dashNoRidersDataHint')}
      />
    );
  }

  return (
    <div className="space-y-5">
      <DashboardFleetCommitmentCard
        monthYear={dashboard.monthYear}
        riders={riderProfiles}
        totalRegisteredEmployees={dashboard.summary.activeEmployees}
        activeRidersCount={dashboard.summary.activeRiders}
        onRiderClick={onRiderClick}
      />

      {riderProfiles.length > 0 && (
        <PerformanceDetailedTable riders={riderProfiles} onRiderClick={onRiderClick} />
      )}
    </div>
  );
}
