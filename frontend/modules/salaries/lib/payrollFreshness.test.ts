import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import { payrollChangedForAllMonths, payrollMonthChanged } from './payrollFreshness';
import { salaryQueryKeys } from './queryKeys';

const ORDERS_KEY = ['orders', 'u1'] as const;
const OTHER_USER_KEY = ['salaries', 'u2', 'context', '2026-10'] as const;

describe('payrollFreshness', () => {
  let queryClient: QueryClient;

  const invalidated = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;

  beforeEach(() => {
    queryClient = new QueryClient();
    queryClient.setQueryData(salaryQueryKeys.context('u1', '2026-10'), { v: 1 });
    queryClient.setQueryData(salaryQueryKeys.preview('u1', '2026-10'), { v: 1 });
    queryClient.setQueryData(salaryQueryKeys.context('u1', '2026-11'), { v: 1 });
    queryClient.setQueryData(salaryQueryKeys.preview('u1', '2026-11'), { v: 1 });
    queryClient.setQueryData(ORDERS_KEY, { v: 1 });
    queryClient.setQueryData(OTHER_USER_KEY, { v: 1 });
  });

  it('payrollMonthChanged invalidates context and preview of that month only', async () => {
    await payrollMonthChanged(queryClient, 'u1', '2026-10');

    expect(invalidated(salaryQueryKeys.context('u1', '2026-10'))).toBe(true);
    expect(invalidated(salaryQueryKeys.preview('u1', '2026-10'))).toBe(true);
    expect(invalidated(salaryQueryKeys.context('u1', '2026-11'))).toBe(false);
    expect(invalidated(salaryQueryKeys.preview('u1', '2026-11'))).toBe(false);
    expect(invalidated(ORDERS_KEY)).toBe(false);
  });

  it('payrollChangedForAllMonths invalidates every salary key of the user only', async () => {
    await payrollChangedForAllMonths(queryClient, 'u1');

    expect(invalidated(salaryQueryKeys.context('u1', '2026-10'))).toBe(true);
    expect(invalidated(salaryQueryKeys.preview('u1', '2026-10'))).toBe(true);
    expect(invalidated(salaryQueryKeys.context('u1', '2026-11'))).toBe(true);
    expect(invalidated(salaryQueryKeys.preview('u1', '2026-11'))).toBe(true);
    expect(invalidated(OTHER_USER_KEY)).toBe(false);
    expect(invalidated(ORDERS_KEY)).toBe(false);
  });
});
