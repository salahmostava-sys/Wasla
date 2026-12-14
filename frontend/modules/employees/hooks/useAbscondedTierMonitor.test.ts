import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Employee, TierRow } from '@modules/employees/types/tier.types';
import {
  findAbscondedTierAlertCandidate,
  useAbscondedTierMonitor,
} from './useAbscondedTierMonitor';

const mocks = vi.hoisted(() => ({
  getAssignmentsByEmployees: vi.fn(),
  updateTiers: vi.fn(),
  toast: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@services/employeeTierService', () => ({
  employeeTierService: {
    getActiveAssignmentsWithVehicleByEmployees: mocks.getAssignmentsByEmployees,
    updateTiers: mocks.updateTiers,
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock('@shared/lib/logger', () => ({ logError: mocks.logError }));

const abscondedEmployee: Employee = {
  id: 'employee-1',
  name: 'أحمد علي',
  sponsorship_status: 'absconded',
};

function tier(id: string, deliveryStatus = 'delivered'): TierRow {
  return {
    id,
    sim_number: `050000000${id.slice(-1)}`,
    employee_id: 'employee-1',
    package_type: '20GB',
    renewal_date: '2026-09-01',
    delivery_status: deliveryStatus,
    app_ids: [],
    notes: null,
    created_at: '2026-08-01T00:00:00Z',
  };
}

describe('findAbscondedTierAlertCandidate', () => {
  it('groups only delivered tiers for the first unprocessed absconded employee', () => {
    expect(findAbscondedTierAlertCandidate(
      [tier('tier-1'), tier('tier-2'), tier('tier-3', 'not_delivered')],
      [abscondedEmployee],
      new Set(),
    )).toEqual(expect.objectContaining({
      employeeId: 'employee-1',
      tierIds: ['tier-1', 'tier-2'],
    }));

    expect(findAbscondedTierAlertCandidate(
      [tier('tier-1')],
      [abscondedEmployee],
      new Set(['employee-1']),
    )).toBeNull();
  });
});

describe('useAbscondedTierMonitor', () => {
  beforeEach(() => vi.clearAllMocks());

  it('collects every absconded rider into one list instead of one dialog at a time', async () => {
    mocks.getAssignmentsByEmployees.mockResolvedValue([]);
    const second: Employee = { id: 'employee-2', name: 'سالم', sponsorship_status: 'absconded' };
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1'), { ...tier('tier-2'), employee_id: 'employee-2' }],
      employees: [abscondedEmployee, second],
      canEdit: true,
      refetch: vi.fn(),
    }));

    await waitFor(() => expect(result.current.alerts).toHaveLength(2));
    expect(mocks.getAssignmentsByEmployees).toHaveBeenCalledOnce();
    expect(result.current.visible).toBe(true);
    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(false);
  });

  it('still alerts with an unknown vehicle when assignment loading fails', async () => {
    mocks.getAssignmentsByEmployees.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch: vi.fn(),
    }));

    await waitFor(() => expect(result.current.alerts[0]?.vehiclePlate).toBe('غير مسجلة'));
    expect(mocks.logError).toHaveBeenCalledOnce();
  });

  it('updates every affected tier in a single batch and refreshes after confirmation', async () => {
    const refetch = vi.fn().mockImplementation(() => Promise.resolve());
    mocks.getAssignmentsByEmployees.mockResolvedValue([
      { employee_id: 'employee-1', vehicle_id: 'v1', vehicles: { plate_number: 'أ ب ج 1234' } },
    ]);
    mocks.updateTiers.mockImplementation(() => Promise.resolve());
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1'), tier('tier-2')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch,
    }));

    await waitFor(() => expect(result.current.alerts[0]?.vehiclePlate).toBe('أ ب ج 1234'));
    await act(async () => result.current.confirm());

    expect(mocks.updateTiers).toHaveBeenCalledOnce();
    expect(mocks.updateTiers).toHaveBeenCalledWith(['tier-1', 'tier-2'], { delivery_status: 'not_delivered' });
    expect(refetch).toHaveBeenCalledOnce();
    expect(result.current.reviewOpen).toBe(false);
  });
});
