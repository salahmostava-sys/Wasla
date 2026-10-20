import { useQuery } from '@tanstack/react-query';

import { useTemporalContext } from '@app/providers/TemporalContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { performanceService } from '@services/performanceService';
import { RiderProfilePerformanceCard } from '@modules/dashboard/components/RiderProfilePerformanceCard';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useTl } from '@app/i18n/literals';

export function EmployeePerformanceTab(props: Readonly<{ employeeId: string }>) {
  const tl = useTl();
  const { employeeId } = props;
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { selectedMonth } = useTemporalContext();

  const performanceQuery = useQuery({
    queryKey: ['employee-performance', uid, employeeId, selectedMonth] as const,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => performanceService.getRiderProfile(employeeId, selectedMonth),
  });

  if (performanceQuery.isLoading) {
    return <Skeleton className="bg-card h-72 shadow-card rounded-2xl" />;
  }

  if (performanceQuery.isError || !performanceQuery.data) {
    return (
      <div className="bg-card border border-border/60 p-6 text-sm text-muted-foreground rounded-2xl">
        {tl('تعذر تحميل تحليل الأداء.')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Unified Rider Profile Performance Card ── */}
      <RiderProfilePerformanceCard data={performanceQuery.data} />
    </div>
  );
}
