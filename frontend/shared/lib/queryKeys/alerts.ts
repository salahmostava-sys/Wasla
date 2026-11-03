import type { QueryClient, Updater } from '@tanstack/react-query';
import type { AppLanguage } from '@app/i18n/language';
import type { Alert } from '@shared/lib/alertsBuilder';

export const alertQueryKeys = {
  all: ['alerts'] as const,
  summaries: (uid: string) => ['alerts', uid, 'summary'] as const,
  summary: (uid: string, alertDays: number) => ['alerts', uid, 'summary', alertDays] as const,
  pageDataRoot: (uid: string) => ['alerts', uid, 'page-data'] as const,
  // The language is part of the key because buildAlertsFromResponses translates
  // descriptions and entity names while it builds, so a cached page is only right
  // for the language it was built in. Switching language fetches a fresh page.
  pageData: (uid: string, alertDays: number, language: AppLanguage, minHorizonDate?: string) =>
    ['alerts', uid, 'page-data', alertDays, language, minHorizonDate ?? null] as const,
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
