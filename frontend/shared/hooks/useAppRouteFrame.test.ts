import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAppRouteFrame } from './useAppRouteFrame';

describe('useAppRouteFrame', () => {
  it('updates the document title and page transition key when the route changes', () => {
    const { result, rerender } = renderHook(
      ({ pathname }) => useAppRouteFrame(pathname, 'ar', 'وصلة', 'لوحة التحكم'),
      { initialProps: { pathname: '/' } },
    );
    const dashboardKey = result.current.pageKey;
    expect(result.current.isDashboardRoute).toBe(true);
    expect(document.title).toContain('وصلة');

    rerender({ pathname: '/employees' });

    // Same render as the pathname change — no follow-up render that would remount the page.
    expect(result.current.pageKey).not.toBe(dashboardKey);
    expect(result.current.isDashboardRoute).toBe(false);
    expect(document.title).toContain(result.current.pageTitle);

    const employeesKey = result.current.pageKey;
    rerender({ pathname: '/employees' });
    expect(result.current.pageKey).toBe(employeesKey);
  });
});
