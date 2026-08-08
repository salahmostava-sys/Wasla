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

    queryClient.setQueryData(alertQueryKeys.pageData('user-1', 90), [alert]);
    queryClient.setQueryData(alertQueryKeys.assignableUsers('user-1'), assignees);
    queryClient.setQueryData(alertQueryKeys.summary('user-1', 90), summary);

    updateCachedAlertPages(queryClient, 'user-1', (alerts) =>
      alerts?.map((cachedAlert) => ({ ...cachedAlert, resolved: true })),
    );

    expect(queryClient.getQueryData<Alert[]>(alertQueryKeys.pageData('user-1', 90))?.[0]?.resolved).toBe(true);
    expect(queryClient.getQueryData(alertQueryKeys.assignableUsers('user-1'))).toEqual(assignees);
    expect(queryClient.getQueryData(alertQueryKeys.summary('user-1', 90))).toEqual(summary);
  });
});
