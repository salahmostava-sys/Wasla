import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAppRouteFrame } from './useAppRouteFrame';

describe('useAppRouteFrame', () => {
  it('updates the document title and page transition key when the route changes', async () => {
    const { result, rerender } = renderHook(
      ({ pathname }) => useAppRouteFrame(pathname, 'ar', 'وصلة', 'لوحة التحكم'),
      { initialProps: { pathname: '/' } },
    );
    expect(result.current.pageKey).toBe(0);
    expect(result.current.isDashboardRoute).toBe(true);
    expect(document.title).toContain('وصلة');

    rerender({ pathname: '/employees' });

    await waitFor(() => expect(result.current.pageKey).toBe(1));
    expect(result.current.isDashboardRoute).toBe(false);
    expect(document.title).toContain(result.current.pageTitle);
  });
});
