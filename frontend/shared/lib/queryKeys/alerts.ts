import type { QueryClient, Updater } from '@tanstack/react-query';
import type { Alert } from '@shared/lib/alertsBuilder';

export const alertQueryKeys = {
  all: ['alerts'] as const,
  summaries: (uid: string) => ['alerts', uid, 'summary'] as const,
  summary: (uid: string, alertDays: number) => ['alerts', uid, 'summary', alertDays] as const,
  pageDataRoot: (uid: string) => ['alerts', uid, 'page-data'] as const,
  pageData: (uid: string, alertDays: number, minHorizonDate?: string) =>
    ['alerts', uid, 'page-data', alertDays, minHorizonDate ?? null] as const,
  assignableUsers: (uid: string) => ['alerts', uid, 'assignable-users'] as const,
};

export function updateCachedAlertPages(
  queryClient: QueryClient,
  uid: string,
  updater: Updater<Alert[] | undefined, Alert[] | undefined>,
) {
  queryClient.setQueriesData<Alert[]>({ queryKey: alertQueryKeys.pageDataRoot(uid) }, updater);
}

export async function invalidateAlertData(queryClient: QueryClient, uid: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: alertQueryKeys.pageDataRoot(uid) }),
    queryClient.invalidateQueries({ queryKey: alertQueryKeys.summaries(uid) }),
  ]);
}
