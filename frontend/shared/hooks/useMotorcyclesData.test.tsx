import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getVehicleInventory } from '@services/vehicleReportService';
import { motorcyclesDataQueryKey, useMotorcyclesData } from './useMotorcyclesData';

vi.mock('@services/vehicleReportService', () => ({
  getVehicleInventory: vi.fn(),
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user-123' }, session: { access_token: 'tok' } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ userId: 'test-user-123', authReady: true }),
  authQueryUserId: (id: string) => id,
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useMotorcyclesData hook', () => {
  it('generates query keys correctly', () => {
    expect(motorcyclesDataQueryKey('user-1')).toEqual(['motorcycles', 'user-1', 'list']);
  });

  it('fetches vehicle report data successfully', async () => {
    const mockReport = [{ id: 'veh-1', plate: '1234 ABC' }];
    vi.mocked(getVehicleInventory).mockResolvedValue(mockReport as never);

    const { result } = renderHook(() => useMotorcyclesData(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(mockReport);
  });
});
