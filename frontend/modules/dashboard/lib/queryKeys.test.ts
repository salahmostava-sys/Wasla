import { describe, expect, it } from 'vitest';
import { dashboardQueryKeys } from './queryKeys';

describe('dashboardQueryKeys', () => {
  it('builds the performance dashboard key from user and month', () => {
    expect(dashboardQueryKeys.performance('u1', '2026-10')).toEqual(['performance-dashboard', 'u1', '2026-10']);
  });
});
