import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { appService } from '@services/appService';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';
import { useActiveApps } from './useActiveApps';

const month = vi.hoisted(() => ({ selectedMonth: '2026-12' }));
vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => month }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'operator' }),
  authQueryUserId: (id: string) => id,
}));
vi.mock('@services/appService', () => ({ appService: { getMonthlyApps: vi.fn() } }));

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
    is_active_this_month: selectedMonth === '2026-12',
  }]);

  const { result, rerender } = renderHook(useActiveApps, { wrapper: createQueryClientWrapper() });
  await waitFor(() => expect(result.current.data?.map((app) => app.name)).toEqual(['Amazon']));

  month.selectedMonth = '2027-01';
  rerender();
  await waitFor(() => expect(result.current.data).toEqual([]));
});
