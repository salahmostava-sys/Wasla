import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vehicleService } from '@services/vehicleService';
import { vehicleAssignmentDataQueryKey, useVehicleAssignmentData } from './useVehicleAssignmentData';

vi.mock('@services/vehicleService', () => ({
  vehicleService: {
    getAssignmentsWithRelations: vi.fn(),
    getRentalAssignmentsWithRelations: vi.fn(),
    getAll: vi.fn(),
    getActiveEmployees: vi.fn(),
  },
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

describe('useVehicleAssignmentData hook', () => {
  it('generates query keys correctly', () => {
    expect(vehicleAssignmentDataQueryKey('user-1', '2026-07')).toEqual([
      'vehicle-assignment',
      'user-1',
      'page-data',
      '2026-07',
    ]);
  });

  it('fetches assignments, vehicles, and active employees concurrently', async () => {
    const mockAssignments = [{ id: 'asgn-1', vehicle_id: 'v1', employee_id: 'e1' }];
    const mockVehicles = [{ id: 'v1', plate: '1234 ABC' }];
    const mockEmployees = [{ id: 'e1', name: 'Rider 1' }];

    vi.mocked(vehicleService.getAssignmentsWithRelations).mockResolvedValue(mockAssignments as never);
    vi.mocked(vehicleService.getRentalAssignmentsWithRelations).mockResolvedValue([]);
    vi.mocked(vehicleService.getAll).mockResolvedValue(mockVehicles as never);
    vi.mocked(vehicleService.getActiveEmployees).mockResolvedValue(mockEmployees as never);

    const { result } = renderHook(() => useVehicleAssignmentData('2026-07'), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      assignments: mockAssignments,
      rentalAssignments: [],
      vehicles: mockVehicles,
      employees: mockEmployees,
    });
  });
});
