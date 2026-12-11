import { useQuery } from '@tanstack/react-query';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { appService } from '@services/appService';

export function useActiveApps() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { selectedMonth } = useTemporalContext();

  return useQuery({
    queryKey: ['apps', uid, 'employee-options', selectedMonth],
    queryFn: async () => (await appService.getMonthlyApps(selectedMonth)).filter((app) => app.is_active_this_month),
    enabled,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}
