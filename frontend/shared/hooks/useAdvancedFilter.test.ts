import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type FilterConfig, useAdvancedFilter } from './useAdvancedFilter';

describe('useAdvancedFilter hook', () => {
  const configs: FilterConfig[] = [
    { key: 'status', label: 'الحالة', type: 'single_select', defaultValues: ['active'] },
    { key: 'city', label: 'المدينة', type: 'multi_select', defaultValues: [] },
  ];

  it('initializes filter state with defaultValues', () => {
    const { result } = renderHook(() => useAdvancedFilter(configs));
    expect(result.current.filters.status).toEqual(['active']);
    expect(result.current.filters.city).toEqual([]);
    expect(result.current.activeCount).toBe(0);
  });

  it('updates filter value and recalculates activeCount', () => {
    const { result } = renderHook(() => useAdvancedFilter(configs));

    act(() => {
      result.current.setFilter('city', ['Riyadh']);
    });

    expect(result.current.filters.city).toEqual(['Riyadh']);
    expect(result.current.activeCount).toBe(1);

    act(() => {
      result.current.resetFilters();
    });

    expect(result.current.filters.city).toEqual([]);
    expect(result.current.activeCount).toBe(0);
  });
});
