import { useQuery } from '@tanstack/react-query';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { employeeProfileService } from '@services/employeeProfileService';
import type { ProfileActivity, ProfileVehicleAssignment } from './employeeProfile.types';

const PROFILE_STALE_TIME = 5 * 60_000;

/** Everything the rider profile reads, each list defaulting to empty until it loads. */
export function useEmployeeProfileData(employeeId: string) {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);

  const relatedDataQuery = useQuery({
    queryKey: ['employee-profile', uid, employeeId] as const,
    enabled,
    staleTime: PROFILE_STALE_TIME,
    queryFn: () => employeeProfileService.getRelatedData(employeeId),
  });
  const assignmentsQuery = useQuery({
    queryKey: ['employee-vehicle-assignments', uid, employeeId] as const,
    enabled,
    staleTime: PROFILE_STALE_TIME,
    queryFn: () => employeeProfileService.getVehicleAssignments(employeeId),
  });
  // Admin-only under RLS: the service turns a permission error into an empty list.
  const activityQuery = useQuery({
    queryKey: ['employee-activity', uid, employeeId] as const,
    enabled,
    staleTime: PROFILE_STALE_TIME,
    queryFn: () => employeeProfileService.getRecentActivity(employeeId),
  });

  useQueryErrorToast(relatedDataQuery.isError, relatedDataQuery.error, undefined, relatedDataQuery.refetch);

  const related = relatedDataQuery.data;
  return {
    advances: related?.advances ?? [],
    salaries: related?.salaries ?? [],
    employeeApps: related?.employeeApps ?? [],
    dailyOrders: related?.dailyOrders ?? [],
    loading: relatedDataQuery.isLoading,
    vehicleAssignments: (assignmentsQuery.data ?? []) as ProfileVehicleAssignment[],
    assignmentsLoading: assignmentsQuery.isLoading,
    activity: (activityQuery.data ?? []) as ProfileActivity[],
    activityLoading: activityQuery.isLoading,
  };
}
