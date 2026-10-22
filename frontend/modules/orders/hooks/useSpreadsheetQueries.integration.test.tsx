import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryBuilder } from '@shared/test/mocks/supabaseClientMock';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

// Keep the hook, services, monthly activation logic, and React Query real.
vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'apps') {
        return createQueryBuilder({ data: [
          { id: 'hybrid', name: 'Hybrid', work_type: 'hybrid', is_active: false },
          { id: 'shift', name: 'Shift', work_type: 'shift', is_active: true },
        ], error: null });
      }
      if (table === 'app_monthly_activations') {
        const response = { data: [] as Array<{ app_id: string; is_active: boolean }>, error: null };
        return createQueryBuilder(response, (method, args) => {
          if (method === 'eq' && args[0] === 'month_year') {
            response.data = [{ app_id: 'hybrid', is_active: args[1] === '2026-10' }];
          }
        });
      }
      return createQueryBuilder({ data: [], error: null });
    },
  },
}));

import { useSpreadsheetQueries } from './useSpreadsheetQueries';

describe('monthly app visibility in the orders grid', () => {
  it('shows a monthly-enabled hybrid app and refreshes visibility when the month changes', async () => {
    const { result, rerender } = renderHook(
      ({ month }) => useSpreadsheetQueries('user-1', true, 2026, month, undefined),
      { initialProps: { month: 10 }, wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.apps.map((app) => app.id)).toEqual(['hybrid']);

    rerender({ month: 11 });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.apps).toEqual([]);

    rerender({ month: 10 });

    await waitFor(() => expect(result.current.apps.map((app) => app.id)).toEqual(['hybrid']));
  });
});

describe('orders month data while unavailable', () => {
  it('keeps the same empty object across renders, so the grid sync effect cannot loop', () => {
    // Disabled = data undefined, the same state as loading or a failed request.
    // A fresh `{}` per render made useSpreadsheetGrid's setData effect re-fire forever
    // ("Maximum update depth exceeded" on /orders).
    const { result, rerender } = renderHook(
      () => useSpreadsheetQueries('user-1', false, 2026, 10, undefined),
      { wrapper: createQueryClientWrapper() },
    );
    const first = result.current.spreadsheetMonthData;
    rerender();
    rerender();
    expect(result.current.spreadsheetMonthData).toBe(first);
    expect(result.current.spreadsheetMonthData).toEqual({});
  });
});
