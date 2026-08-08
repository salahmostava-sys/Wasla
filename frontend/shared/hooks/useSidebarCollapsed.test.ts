import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  setSidebarCollapsedPreference,
  useSidebarCollapsed,
} from './useSidebarCollapsed';

describe('useSidebarCollapsed', () => {
  beforeEach(() => {
    setSidebarCollapsedPreference(false);
    localStorage.clear();
  });

  it('updates every subscriber immediately when the sidebar toggles in the same window', () => {
    const first = renderHook(() => useSidebarCollapsed());
    const second = renderHook(() => useSidebarCollapsed());

    act(() => setSidebarCollapsedPreference(true));

    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(true);
    expect(localStorage.getItem('sidebar_collapsed')).toBe('true');
  });

  it('reacts to storage changes from another window', () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    localStorage.setItem('sidebar_collapsed', 'true');

    act(() => {
      globalThis.dispatchEvent(new StorageEvent('storage', { key: 'sidebar_collapsed' }));
    });

    expect(result.current).toBe(true);
  });
});
