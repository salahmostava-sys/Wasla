import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_edit: true } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => '__unauthenticated__',
  useAuthQueryGate: () => ({ enabled: false, userId: null }),
}));

vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-07' }),
}));

const { upsertDailyMileage, payrollMonthChanged, getDailyMileageByMonth } = vi.hoisted(() => ({
  upsertDailyMileage: vi.fn().mockResolvedValue(undefined),
  getDailyMileageByMonth: vi.fn().mockResolvedValue([]),
  payrollMonthChanged: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@modules/salaries/lib/payrollFreshness', () => ({ payrollMonthChanged }));

vi.mock('@modules/fuel/hooks/useFuel', () => ({
  useFuel: () => ({
    upsertDailyMileage,
    getDailyMileageByMonth,
    bulkUpsertDailyMileage: vi.fn(),
    deleteDailyMileage: vi.fn(),
  }),
}));

import { useFuelPage } from './useFuelPage';

function fuelPageWrapper(initialEntry = '/fuel') {
  const QueryProvider = createQueryClientWrapper();
  return function FuelPageProviders({ children }: PropsWithChildren) {
    return <MemoryRouter initialEntries={[initialEntry]}><QueryProvider>{children}</QueryProvider></MemoryRouter>;
  };
}

describe('useFuelPage', () => {
  it('marks the month payroll stale after a fuel cell is saved, not when the save fails', async () => {
    const { result } = renderHook(() => useFuelPage(), { wrapper: fuelPageWrapper() });

    upsertDailyMileage.mockRejectedValueOnce(new Error('save failed'));
    await act(async () => { await result.current.saveMetricCell('emp-1', '2026-07-03', 'fuel', 12); });
    expect(payrollMonthChanged).not.toHaveBeenCalled();

    await act(async () => { await result.current.saveMetricCell('emp-1', '2026-07-03', 'fuel', 12); });
    await waitFor(() => expect(payrollMonthChanged).toHaveBeenCalledWith(expect.anything(), '__unauthenticated__', '2026-07'));
  });

  it('marks the month payroll stale after a bulk import refresh', async () => {
    const { result } = renderHook(() => useFuelPage(), { wrapper: fuelPageWrapper() });
    payrollMonthChanged.mockClear();
    await act(async () => { await result.current.refreshAfterImport(); });
    expect(payrollMonthChanged).toHaveBeenCalledWith(expect.anything(), '__unauthenticated__', '2026-07');
  });

  it('initializes empty derived rows before authenticated query data arrives', () => {
    const { result } = renderHook(() => useFuelPage(), {
      wrapper: fuelPageWrapper(),
    });

    expect(result.current.monthOrdersMap).toEqual({});
    expect(result.current.ridersForTab).toEqual([]);
    expect(result.current.dailyRows).toEqual([]);
  });

  it('UX-12 restores rider search and platform filters from a shared URL', () => {
    const { result } = renderHook(() => useFuelPage(), {
      wrapper: fuelPageWrapper('/fuel?tab=km&search=أحمد&platform=delivery-platform'),
    });

    expect(result.current.search).toBe('أحمد');
    expect(result.current.platformTab).toBe('delivery-platform');
  });

  it('UX-12 keeps combined fuel filters readable in the URL while preserving the selected section', () => {
    const { result } = renderHook(() => ({ fuel: useFuelPage(), location: useLocation() }), {
      wrapper: fuelPageWrapper('/fuel?tab=km'),
    });

    act(() => result.current.fuel.setSearch('Khaled Hassan'));
    act(() => result.current.fuel.setPlatformTab('delivery-platform'));

    const params = new URLSearchParams(result.current.location.search);
    expect(params.get('search')).toBe('Khaled Hassan');
    expect(params.get('platform')).toBe('delivery-platform');
    expect(params.get('tab')).toBe('km');
  });
});

describe('useFuelPage cell save on an existing row', () => {
  const MILEAGE_KEY = ['fuel', '__unauthenticated__', 'mileage-by-month', '2026-07'];
  const EMPLOYEE_ID = '11111111-1111-4111-8111-111111111111';
  const seededWrapper = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(MILEAGE_KEY, [
      { id: 'row-1', employee_id: EMPLOYEE_ID, date: '2026-07-03', km_total: 40, fuel_cost: 5, notes: null },
    ]);
    return function Seeded({ children }: PropsWithChildren) {
      return <MemoryRouter><QueryClientProvider client={client}>{children}</QueryClientProvider></MemoryRouter>;
    };
  };

  it('patches the cached month instead of refetching it', async () => {
    getDailyMileageByMonth.mockClear();
    payrollMonthChanged.mockResolvedValue(undefined);
    upsertDailyMileage.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useFuelPage(), { wrapper: seededWrapper() });

    await act(async () => { await result.current.saveMetricCell(EMPLOYEE_ID, '2026-07-03', 'fuel', 12); });

    expect(upsertDailyMileage).toHaveBeenLastCalledWith(
      expect.objectContaining({ km_total: 40, fuel_cost: 12 }),
      'row-1',
    );
    await waitFor(() => expect(result.current.monthDailyRows[0]).toMatchObject({ km_total: 40, fuel_cost: 12 }));
    expect(getDailyMileageByMonth).not.toHaveBeenCalled();
  });

  it('restores the previous value when the save fails', async () => {
    upsertDailyMileage.mockRejectedValueOnce(new Error('save failed'));
    const { result } = renderHook(() => useFuelPage(), { wrapper: seededWrapper() });

    await act(async () => { await result.current.saveMetricCell(EMPLOYEE_ID, '2026-07-03', 'fuel', 12); });

    expect(upsertDailyMileage).toHaveBeenLastCalledWith(expect.objectContaining({ fuel_cost: 12 }), 'row-1');
    await waitFor(() => expect(result.current.monthDailyRows[0]).toMatchObject({ km_total: 40, fuel_cost: 5 }));
    // A failed save re-reads the month: an overlapping save on the same row may have succeeded.
    await waitFor(() => expect(getDailyMileageByMonth).toHaveBeenCalledTimes(1));
  });
});
