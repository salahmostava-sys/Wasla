import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useUrlParamState } from './useUrlParamState';

function wrapper({ children }: { children: React.ReactNode }) {
  return <MemoryRouter initialEntries={['/?page=1&status=active']}>{children}</MemoryRouter>;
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
});
