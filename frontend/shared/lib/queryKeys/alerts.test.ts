import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { Alert } from '@shared/lib/alertsBuilder';
import { alertQueryKeys, updateCachedAlertPages } from './alerts';

describe('alertQueryKeys', () => {
  it('limits optimistic alert updates to page data caches', () => {
    const queryClient = new QueryClient();
    const alert = { id: 'alert-1', resolved: false } as Alert;
    const assignees = [{ id: 'user-1', name: 'User' }];
    const summary = { unresolvedCount: 1, urgentCount: 0 };

    queryClient.setQueryData(alertQueryKeys.pageData('user-1', 90, 'ar'), [alert]);
    queryClient.setQueryData(alertQueryKeys.assignableUsers('user-1'), assignees);
    queryClient.setQueryData(alertQueryKeys.summary('user-1', 90), summary);

    updateCachedAlertPages(queryClient, 'user-1', (alerts) =>
      alerts?.map((cachedAlert) => ({ ...cachedAlert, resolved: true })),
    );

    expect(queryClient.getQueryData<Alert[]>(alertQueryKeys.pageData('user-1', 90, 'ar'))?.[0]?.resolved).toBe(true);
    expect(queryClient.getQueryData(alertQueryKeys.assignableUsers('user-1'))).toEqual(assignees);
    expect(queryClient.getQueryData(alertQueryKeys.summary('user-1', 90))).toEqual(summary);
  });

  it('keys cached alert pages by language, because the builder bakes translated text into them', () => {
    expect(alertQueryKeys.pageData('user-1', 90, 'ar', '2030-01-01')).toEqual(['alerts', 'user-1', 'page-data', 90, 'ar', '2030-01-01']);
    expect(alertQueryKeys.pageData('user-1', 90, 'en')).toContain('en');
    expect(alertQueryKeys.pageData('user-1', 90, 'ar')).not.toEqual(alertQueryKeys.pageData('user-1', 90, 'en'));
  });

  it('keeps every language under the page-data root so invalidation and optimistic updates reach both', () => {
    const root = alertQueryKeys.pageDataRoot('user-1');
    expect(alertQueryKeys.pageData('user-1', 90, 'en').slice(0, root.length)).toEqual(root);
  });
});
