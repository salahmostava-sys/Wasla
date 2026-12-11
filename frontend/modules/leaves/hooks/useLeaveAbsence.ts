import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { leaveService } from '@services/leaveService';
import attendanceService from '@services/attendanceService';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { todayISO } from '@shared/lib/formatters';
import { invalidateAlertData } from '@shared/lib/queryKeys/alerts';
import {
  absenceState,
  buildFollowUps,
  expectedReturnDate,
  findAttendanceReturnHint,
  summarizeAbsence,
  type AbsenceRequest,
} from '@shared/lib/leaveAbsence';

const ABSENCE_STALE_MS = 60_000;
const ACTIVE_RIDERS_STALE_MS = 300_000;

/** The approved-absence rows; shared by the leaves page and EmployeeLeaveStatus (one cache entry). */
export function useAbsenceRequestsQuery(enabledOverride = true) {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const today = todayISO();
  const query = useQuery({
    // The window moves with the day; invalidation still matches by the absence(uid) prefix.
    queryKey: [...leaveQueryKeys.absence(uid), today],
    enabled: enabled && enabledOverride,
    queryFn: () => leaveService.getApprovedAbsenceRequests(today),
    retry: defaultQueryRetry,
    staleTime: ABSENCE_STALE_MS,
  });
  return { ...query, uid, today };
}

/** Refreshes everything a return or travel edit changes: the register, the requests tab and the alerts. */
export function useInvalidateAbsence() {
  const queryClient = useQueryClient();
  const uid = authQueryUserId(useAuthQueryGate().userId);
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: leaveQueryKeys.absence(uid) }),
      queryClient.invalidateQueries({ queryKey: leaveQueryKeys.requests(uid) }),
      invalidateAlertData(queryClient, uid),
    ]);
}

export function useLeaveAbsence(showAbsence = true) {
  const { enabled } = useAuthQueryGate();
  const { data, isLoading, error, refetch, uid, today } = useAbsenceRequestsQuery(showAbsence);
  const requests = useMemo<AbsenceRequest[]>(() => data ?? [], [data]);

  // Only riders past their expected return need the attendance hint.
  const hintTargets = useMemo(
    () => requests.filter((req) => {
      const state = absenceState(req, today);
      return state === 'late' || state === 'due_today';
    }),
    [requests, today],
  );
  const hintEmployeeIds = useMemo(
    () => [...new Set(hintTargets.map((req) => req.employee_id))].sort((a, b) => a.localeCompare(b)),
    [hintTargets],
  );
  const hintFrom = useMemo(
    () => hintTargets
      .map((req) => expectedReturnDate(req.end_date))
      .reduce<string | null>((min, date) => (min === null || date < min ? date : min), null) ?? today,
    [hintTargets, today],
  );

  const hintsQuery = useQuery({
    queryKey: leaveQueryKeys.attendanceHints(uid, `${hintFrom}:${hintEmployeeIds.join(',')}`),
    enabled: enabled && showAbsence && hintEmployeeIds.length > 0,
    queryFn: () => attendanceService.getAttendanceForEmployees(hintEmployeeIds, hintFrom, today),
    retry: defaultQueryRetry,
    staleTime: ABSENCE_STALE_MS,
  });

  const activeRidersQuery = useQuery({
    queryKey: leaveQueryKeys.activeRiders(uid),
    enabled: enabled && showAbsence,
    queryFn: () => attendanceService.getActiveEmployeesCount(),
    retry: defaultQueryRetry,
    staleTime: ACTIVE_RIDERS_STALE_MS,
  });

  const hintsByRequest = useMemo(() => {
    const marks = hintsQuery.data ?? [];
    const hints = new Map<string, string>();
    for (const req of hintTargets) {
      const hint = findAttendanceReturnHint(req, marks, today);
      if (hint) hints.set(req.id, hint);
    }
    return hints;
  }, [hintsQuery.data, hintTargets, today]);

  const summary = useMemo(() => summarizeAbsence(requests, today), [requests, today]);
  const followUps = useMemo(() => buildFollowUps(requests, today), [requests, today]);

  return {
    requests,
    summary,
    followUps,
    hintsByRequest,
    activeRiders: activeRidersQuery.data ?? null,
    today,
    loading: isLoading,
    error,
    refetch,
  };
}
