import { useMemo } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { defaultQueryRetry } from '@shared/lib/query';
import { employeeService } from '@services/employeeService';
import { leaveService } from '@services/leaveService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';

export function useLeaveRequestData({
  open,
  employeeId,
  leaveTypeId,
  contextLoading,
  contextError,
}: Readonly<{
  open: boolean;
  employeeId: string;
  leaveTypeId: string;
  contextLoading: boolean;
  contextError: unknown;
}>) {
  const uid = authQueryUserId(useAuthQueryGate().userId);
  const employeesQuery = useQuery({
    queryKey: leaveQueryKeys.employeesForRequest(uid),
    enabled: open,
    queryFn: () => employeeService.getActiveEmployees(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  const employees = useMemo(() => employeesQuery.data ?? [], [employeesQuery.data]);

  const employeeOptions = useMemo(
    () => employees.map((emp) => ({ value: emp.id, label: emp.name })),
    [employees],
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === employeeId) ?? null,
    [employees, employeeId],
  );

  const leaveTypesQuery = useQuery({
    queryKey: leaveQueryKeys.types(uid),
    enabled: open,
    queryFn: () => leaveService.getLeaveTypes(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  const leaveTypes = leaveTypesQuery.data ?? [];

  const holidaysQuery = useQuery({
    queryKey: leaveQueryKeys.holidays(uid),
    enabled: open,
    queryFn: () => leaveService.getHolidays(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  const requestQueries = [employeesQuery, leaveTypesQuery, holidaysQuery];
  const requestDataError = firstRequestError(requestQueries) || contextError;
  const requestDataReady =
    requestContextReady(contextLoading, contextError) && requestQueries.every(requestQueryReady);
  const requestDataLoading = contextLoading || requestQueries.some((query) => query.isFetching);

  const selectedType = leaveTypes.find((type) => type.id === leaveTypeId);

  return {
    employeeOptions,
    selectedEmployee,
    selectedType,
    leaveTypes,
    holidaysQuery,
    requestQueries,
    requestDataError,
    requestDataReady,
    requestDataLoading,
  };
}

function firstRequestError(queries: Pick<UseQueryResult<unknown, unknown>, 'isError' | 'error'>[]) {
  return queries.find((query) => query.isError)?.error;
}

function requestQueryReady(query: Pick<UseQueryResult<unknown>, 'data' | 'isError'>): boolean {
  return query.data !== undefined && !query.isError;
}

function requestContextReady(loading: boolean, error: unknown): boolean {
  return !loading && !error;
}
