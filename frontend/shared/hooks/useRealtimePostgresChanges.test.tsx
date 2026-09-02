import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { realtimeService } from '@services/realtimeService';
import { useRealtimePostgresChanges } from './useRealtimePostgresChanges';

const unsubscribe = vi.fn();

vi.mock('@services/realtimeService', () => ({
  realtimeService: {
    subscribeToTables: vi.fn(() => unsubscribe),
  },
}));

describe('useRealtimePostgresChanges', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps one subscription when a rerender supplies the same table values', () => {
    const { rerender, unmount } = renderHook(
      ({ tables }) => useRealtimePostgresChanges('employees', tables, vi.fn()),
      { initialProps: { tables: ['employees', 'apps'] as readonly string[] } },
    );

    rerender({ tables: ['employees', 'apps'] });

    expect(realtimeService.subscribeToTables).toHaveBeenCalledTimes(1);
    expect(unsubscribe).not.toHaveBeenCalled();

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('replaces the subscription when the table values really change', () => {
    const { rerender, unmount } = renderHook(
      ({ tables }) => useRealtimePostgresChanges('employees', tables, vi.fn()),
      { initialProps: { tables: ['employees'] as readonly string[] } },
    );

    rerender({ tables: ['employees', 'apps'] });

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(realtimeService.subscribeToTables).toHaveBeenCalledTimes(2);

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
