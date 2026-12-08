import { format, startOfMonth } from 'date-fns';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { letterService, type LetterListFilters } from '@services/letterService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { lettersQueryKeys } from '../lib/queryKeys';

/** Saved letters for the «المحفوظة» tab (paged, filtered). */
export function useLettersList(filters: LetterListFilters, enabledByPermission: boolean) {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  return useQuery({
    queryKey: lettersQueryKeys.list(uid, filters),
    queryFn: () => letterService.list(filters),
    enabled: enabled && enabledByPermission,
    placeholderData: keepPreviousData,
  });
}

/** Header tiles: letters this month, total, cancelled. */
export function useLetterStats(enabledByPermission: boolean) {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
  return useQuery({
    queryKey: lettersQueryKeys.stats(uid, monthStart),
    queryFn: () => letterService.stats(monthStart),
    enabled: enabled && enabledByPermission,
  });
}
