import {
  useQuery,
  type QueryFunctionContext,
  type QueryKey,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useAuth } from '@app/providers/AuthContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';

type UseAuthedQueryParams<TData, TQueryKey extends QueryKey> = {
  buildQueryKey: (uid: string) => TQueryKey;
  queryFn: (context: QueryFunctionContext<TQueryKey>) => Promise<TData>;
  errorTitle?: string;
  notifyOnError?: boolean;
  staleTime?: number;
  gcTime?: number;
  enabled?: boolean;
  requireUser?: boolean;
  refetchOnWindowFocus?: boolean | 'always';
  refetchOnReconnect?: boolean | 'always';
};

function queryTiming(options: Pick<UseAuthedQueryParams<unknown, QueryKey>,
  'staleTime' | 'gcTime' | 'refetchOnWindowFocus' | 'refetchOnReconnect'>) {
  const { staleTime, gcTime, refetchOnWindowFocus, refetchOnReconnect } = options;
  return {
    ...(staleTime !== undefined && { staleTime }),
    ...(gcTime !== undefined && { gcTime }),
    ...(refetchOnWindowFocus !== undefined && { refetchOnWindowFocus }),
    ...(refetchOnReconnect !== undefined && { refetchOnReconnect }),
  };
}

function canRunQuery(session: unknown, ready: boolean, requireUser: boolean, hasUser: boolean, enabled: boolean) {
  return Boolean(session) && ready && (!requireUser || hasUser) && enabled;
}

export function useAuthedQuery<TData, TQueryKey extends QueryKey = QueryKey>({
  buildQueryKey,
  queryFn,
  errorTitle,
  notifyOnError = true,
  staleTime,
  gcTime,
  enabled = true,
  requireUser = true,
  refetchOnWindowFocus,
  refetchOnReconnect,
}: UseAuthedQueryParams<TData, TQueryKey>): UseQueryResult<TData> {
  const { user, session } = useAuth();
  const { userId, authReady } = useAuthQueryGate();
  const uid = authQueryUserId(user?.id ?? userId);

  const query = useQuery<TData, Error, TData, TQueryKey>({
    queryKey: buildQueryKey(uid),
    queryFn,
    ...queryTiming({ staleTime, gcTime, refetchOnWindowFocus, refetchOnReconnect }),
    enabled: canRunQuery(session, authReady, requireUser, Boolean(user?.id), enabled),
    structuralSharing: false,
  });

  useQueryErrorToast(
    notifyOnError && query.isError,
    notifyOnError ? query.error : null,
    errorTitle,
    notifyOnError ? query.refetch : undefined,
  );
  return query;
}
