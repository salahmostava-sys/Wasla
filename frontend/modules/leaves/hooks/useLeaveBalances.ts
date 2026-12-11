import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { leaveService } from '@services/leaveService';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { defaultQueryRetry } from '@shared/lib/query';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

export function useLeaveBalances(showBalances = true) {
  const { enabled, userId } = useAuthQueryGate();
  const queryClient = useQueryClient();
  const uid = authQueryUserId(userId);
  const { permissions } = usePermissions('leaves');
  const [search, setSearch] = useState('');

  const {
    data: balances = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: leaveQueryKeys.balances(uid),
    enabled: enabled && showBalances,
    queryFn: () => leaveService.getBalances(),
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const { data: policy = null, isLoading: policyLoading, error: policyError, refetch: refetchPolicy } = useQuery({
    queryKey: leaveQueryKeys.activePolicy(uid),
    enabled,
    queryFn: () => leaveService.getActivePolicy(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const filtered = useMemo<LeaveBalance[]>(() => {
    const term = search.trim().toLowerCase();
    if (!term) return balances;
    return balances.filter((row) => row.employee_name.toLowerCase().includes(term));
  }, [balances, search]);

  /**
   * إجماليات على المصفَّى لا على الكل — الرقم المعروض يجب أن يطابق ما تراه العين
   * في الجدول، وإلا بدا مجموع الأعمدة مخالفاً لمجموع الصفوف الظاهرة.
   */
  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, row) => ({
        settled: acc.settled + row.settled_days,
        pending: acc.pending + row.pending_days,
        available: acc.available + row.available_days,
      }),
      { settled: 0, pending: 0, available: 0 },
    );
  }, [filtered]);

  return {
    balances: filtered,
    totals,
    policy,
    loading: isLoading || policyLoading,
    error: error || policyError,
    search,
    setSearch,
    permissions,
    refetch: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: leaveQueryKeys.balances(uid) }),
      refetchPolicy(),
    ]),
  };
}
