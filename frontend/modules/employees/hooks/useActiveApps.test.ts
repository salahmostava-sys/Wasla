import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { TemporalProvider, useTemporalContext } from '@app/providers/TemporalContext';
import { appService } from '@services/appService';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';
import { useActiveApps } from './useActiveApps';

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'operator' }),
  authQueryUserId: (id: string) => id,
}));
vi.mock('@services/appService', () => ({ appService: { getMonthlyApps: vi.fn() } }));

function createWrapper() {
  const QueryWrapper = createQueryClientWrapper();
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryWrapper, null, createElement(TemporalProvider, null, children));
  };
}

it('includes a platform activated for the selected month and removes it on a month with no activation', async () => {
  const getMonthlyApps = vi.mocked(appService.getMonthlyApps);
  getMonthlyApps.mockImplementation(async (selectedMonth) => [{
    id: 'amazon',
    name: 'Amazon',
    name_en: 'Amazon',
    brand_color: '#ff9900',
    text_color: '#000000',
    is_active: false,
    is_archived: false,
    custom_columns: null,
    work_type: 'orders',
    logo_url: null,
    track_hours: false,
    monthly_hours_target: null,
    default_shift_hours: null,
    is_active_this_month: selectedMonth === '2026-12',
  }]);

  const { result } = renderHook(
    () => ({ activeApps: useActiveApps(), temporal: useTemporalContext() }),
    { wrapper: createWrapper() },
  );

  act(() => result.current.temporal.setSelectedMonth('2026-12'));
  await waitFor(() => expect(result.current.activeApps.data?.map((app) => app.name)).toEqual(['Amazon']));

  act(() => result.current.temporal.setSelectedMonth('2027-01'));
  await waitFor(() => expect(result.current.activeApps.data).toEqual([]));
});
