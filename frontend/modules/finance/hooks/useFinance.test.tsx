import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFinance } from './useFinance';

const financeServiceMock = vi.hoisted(() => ({
  getMonthlySummary: vi.fn(),
  getPlatformStats: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  syncSalariesAsExpenses: vi.fn(),
}));

vi.mock('@services/financeService', () => ({ financeService: financeServiceMock }));
vi.mock('@services/supabase/client', () => {
  throw new Error('useFinance must not import Supabase directly');
});
vi.mock('@services/salaryService', () => {
  throw new Error('useFinance must not import salaryService directly');
});
vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-a' }, session: { access_token: 'test-token' }, authLoading: false }),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-a' }),
  authQueryUserId: (id: string | null) => id ?? '__none__',
}));
vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-04' }),
}));
vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

function createWrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useFinance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    financeServiceMock.getMonthlySummary.mockResolvedValue({
      revenue: 100,
      expenses: 25,
      balance: 75,
      transactions: [],
    });
    financeServiceMock.getPlatformStats.mockResolvedValue({ platforms: [], totalSalaries: 0 });
    financeServiceMock.create.mockResolvedValue({ id: 'tx-new' });
    financeServiceMock.update.mockResolvedValue(undefined);
    financeServiceMock.delete.mockResolvedValue(undefined);
    financeServiceMock.syncSalariesAsExpenses.mockResolvedValue(undefined);
  });

  it('keeps reads behind the finance service boundary', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderHook(() => useFinance(), { wrapper: createWrapper(queryClient) });

    await waitFor(() => {
      expect(financeServiceMock.getMonthlySummary).toHaveBeenCalledWith('2026-04');
      expect(financeServiceMock.getPlatformStats).toHaveBeenCalledWith('2026-04');
    });
  });

  it('invalidates only the authenticated month after finance mutations', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useFinance(), { wrapper: createWrapper(queryClient) });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.createTransaction({
        type: 'revenue', category: 'delivery', amount: 100, month_year: '2026-04', date: '2026-04-01',
      });
      await result.current.updateTransaction({ id: 'tx-1', amount: 150 });
      await result.current.deleteTransaction('tx-1');
      await result.current.syncSalaries();
    });

    const expectedKey = ['finance', 'user-a', '2026-04'];
    expect(invalidateQueries).toHaveBeenCalledTimes(4);
    expect(invalidateQueries.mock.calls.every(([filters]) =>
      JSON.stringify(filters) === JSON.stringify({ queryKey: expectedKey }),
    )).toBe(true);
  });
});
