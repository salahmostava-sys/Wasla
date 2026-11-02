import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useNavigate, useSearchParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useUrlTab } from './useUrlTab';

type Tab = 'overview' | 'settings' | 'reports';

function isValidTab(val: string | null): val is Tab {
  return val === 'overview' || val === 'settings' || val === 'reports';
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <MemoryRouter initialEntries={['/?tab=settings']}>{children}</MemoryRouter>;
}

describe('useUrlTab hook', () => {
  it('restores the previous tab when navigating back if history is enabled', () => {
    const { result } = renderHook(() => ({
      ...useUrlTab(isValidTab, 'overview', { replace: false }),
      navigate: useNavigate(),
    }), { wrapper });

    act(() => result.current.onTabChange('reports'));
    expect(result.current.tab).toBe('reports');
    act(() => result.current.navigate(-1));
    expect(result.current.tab).toBe('settings');
  });
  it('reads active tab from search params or default', () => {
    const { result } = renderHook(() => useUrlTab(isValidTab, 'overview'), { wrapper });
    expect(result.current.tab).toBe('settings');
  });

  it('updates tab in search params when tab changes', () => {
    const { result } = renderHook(
      () => {
        const { tab, onTabChange } = useUrlTab(isValidTab, 'overview');
        const [searchParams] = useSearchParams();
        return { tab, onTabChange, searchParams };
      },
      { wrapper }
    );

    act(() => {
      result.current.onTabChange('reports');
    });

    expect(result.current.searchParams.get('tab')).toBe('reports');
  });

  it('removes tab param from URL when changing back to default tab', () => {
    const { result } = renderHook(
      () => {
        const { tab, onTabChange } = useUrlTab(isValidTab, 'overview');
        const [searchParams] = useSearchParams();
        return { tab, onTabChange, searchParams };
      },
      { wrapper }
    );

    act(() => {
      result.current.onTabChange('overview');
    });

    expect(result.current.searchParams.get('tab')).toBeNull();
  });
});
