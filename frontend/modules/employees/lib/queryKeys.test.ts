import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { refreshQueriesAfterEmployeeImport } from './queryKeys';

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
