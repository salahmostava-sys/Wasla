import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import {
  EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS,
  refreshQueriesAfterEmployeeImport,
} from './queryKeys';

describe('refreshQueriesAfterEmployeeImport', () => {
  it('invalidates declared roots without substring-matching unrelated keys', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['employees', 'user-1'], []);
    queryClient.setQueryData(['orders', 'user-1'], []);
    queryClient.setQueryData(['application-settings'], { theme: 'dark' });

    await refreshQueriesAfterEmployeeImport(queryClient);

    expect(queryClient.getQueryState(['employees', 'user-1'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['orders', 'user-1'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['application-settings'])?.isInvalidated).toBe(false);
  });
});

describe('employee import refreshes every root that projects employee data', () => {
  const projectingRoots = [
    'leaves',
    'finance',
    'wallet',
    'violations',
    'treasury_balances',
    'treasury_transactions',
    'treasury_accounts',
    'treasury_categories',
    'treasury_apps',
    'shifts',
    'residency-fines',
  ];

  it('declares each employee-projecting root', () => {
    expect(EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS).toEqual(expect.arrayContaining(projectingRoots));
  });

  it('invalidates account-scoped caches under those roots', async () => {
    const queryClient = new QueryClient();
    const keys = [
      ['wallet', 'u1'],
      ['leaves', 'u1', 'requests'],
      ['shifts'],
      ['treasury_balances', 'u1'],
    ];
    keys.forEach((key) => queryClient.setQueryData(key, []));

    await refreshQueriesAfterEmployeeImport(queryClient);

    keys.forEach((key) => {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    });
  });
});

describe('refreshQueriesAfterEmployeeImport fetch count', () => {
  it('refetches an active affected query exactly once', async () => {
    const queryClient = new QueryClient();
    const queryFn = vi.fn(() => Promise.resolve([]));
    const observer = new QueryObserver(queryClient, { queryKey: ['employees', 'u1'], queryFn, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
    expect(queryFn).toHaveBeenCalledTimes(1);

    await refreshQueriesAfterEmployeeImport(queryClient);

    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
