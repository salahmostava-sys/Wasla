import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useSearchParams } from 'react-router-dom';
import type { PropsWithChildren } from 'react';
import { describe, expect, it } from 'vitest';
import { useUrlParamState } from './useUrlParamState';

function wrapper({ children }: { children: React.ReactNode }) {
  return <MemoryRouter initialEntries={['/?page=1&status=active']}>{children}</MemoryRouter>;
}

function createWrapper(initialEntry: string) {
  return function RouterWrapper({ children }: PropsWithChildren) {
    return <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>;
  };
}

describe('useUrlParamState hook', () => {
  it('reads current value from search params or fallback default', () => {
    const { result } = renderHook(() => useUrlParamState('page', '1'), { wrapper });
    expect(result.current[0]).toBe('1');

    const { result: fallbackResult } = renderHook(
      () => useUrlParamState('filter', 'all'),
      { wrapper }
    );
    expect(fallbackResult.current[0]).toBe('all');
  });

  it('sets param in URL search params', () => {
    const { result } = renderHook(
      () => {
        const [value, setValue] = useUrlParamState('status', 'all');
        const [searchParams] = useSearchParams();
        return { value, setValue, searchParams };
      },
      { wrapper }
    );

    act(() => {
      result.current.setValue('inactive');
    });

    expect(result.current.searchParams.get('status')).toBe('inactive');
  });

  it('deletes param if value is empty or default', () => {
    const { result } = renderHook(
      () => {
        const [value, setValue] = useUrlParamState('status', 'all');
        const [searchParams] = useSearchParams();
        return { value, setValue, searchParams };
      },
      { wrapper }
    );

    act(() => {
      result.current.setValue('all');
    });

    expect(result.current.searchParams.get('status')).toBeNull();
  });

  it('preserves unrelated parameters and encodes non-ASCII values', () => {
    const { result } = renderHook(() => {
      const [search, setSearch] = useUrlParamState('search');
      const location = useLocation();
      return { search, setSearch, location };
    }, { wrapper: createWrapper('/orders?tab=grid&search=أحمد') });

    expect(result.current.search).toBe('أحمد');

    act(() => result.current.setSearch('محمد'));

    expect(result.current.search).toBe('محمد');
    expect(result.current.location.search).toContain('tab=grid');
    expect(result.current.location.search).toContain(`search=${encodeURIComponent('محمد')}`);
  });

  it('clears the query string entirely when the last param returns to default', () => {
    const { result } = renderHook(() => {
      const [status, setStatus] = useUrlParamState('status', 'all');
      const location = useLocation();
      return { status, setStatus, location };
    }, { wrapper: createWrapper('/salaries?status=approved') });

    act(() => result.current.setStatus('all'));

    expect(result.current.status).toBe('all');
    expect(result.current.location.search).toBe('');
  });
});
