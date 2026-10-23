import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Employee, TierRow } from '@modules/employees/types/tier.types';
import {
  findAbscondedTierAlertCandidate,
  useAbscondedTierMonitor,
} from './useAbscondedTierMonitor';

const mocks = vi.hoisted(() => ({
  getAssignment: vi.fn(),
  updateTier: vi.fn(),
  toast: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@services/employeeTierService', () => ({
  employeeTierService: {
    getActiveAssignmentWithVehicleByEmployee: mocks.getAssignment,
    updateTier: mocks.updateTier,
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

  it('never opens the review by itself — only on request', async () => {
    mocks.getAssignment.mockResolvedValue([]);
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch: vi.fn(),
    }));

    expect(result.current.pending?.employeeId).toBe('employee-1');
    expect(result.current.pendingCount).toBe(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.alert).toBeNull();
    expect(mocks.getAssignment).not.toHaveBeenCalled();
  });

  it('hides a postponed rider for the rest of the visit', async () => {
    mocks.getAssignment.mockResolvedValue([]);
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch: vi.fn(),
    }));
    await act(async () => result.current.openReview());
    await waitFor(() => expect(result.current.alert).not.toBeNull());
    act(() => result.current.dismiss());
    expect(result.current.alert).toBeNull();
    expect(result.current.pending).toBeNull();
    expect(mocks.updateTier).not.toHaveBeenCalled();
  });

  it('still alerts with an unknown vehicle when assignment loading fails', async () => {
    mocks.getAssignment.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch: vi.fn(),
    }));

    await act(async () => result.current.openReview());
    await waitFor(() => expect(result.current.alert?.vehiclePlate).toBe('غير مسجلة'));
    expect(mocks.logError).toHaveBeenCalledOnce();
  });

  it('updates every affected tier and refreshes after confirmation', async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mocks.getAssignment.mockResolvedValue([{ vehicles: { plate_number: 'أ ب ج 1234' } }]);
    mocks.updateTier.mockResolvedValue(undefined);
    const { result } = renderHook(() => useAbscondedTierMonitor({
      tiers: [tier('tier-1'), tier('tier-2')],
      employees: [abscondedEmployee],
      canEdit: true,
      refetch,
    }));

    await act(async () => result.current.openReview());
    await waitFor(() => expect(result.current.alert?.vehiclePlate).toBe('أ ب ج 1234'));
    await act(async () => result.current.confirm());

    expect(mocks.updateTier).toHaveBeenCalledTimes(2);
    expect(mocks.updateTier).toHaveBeenCalledWith('tier-1', { delivery_status: 'not_delivered' });
    expect(refetch).toHaveBeenCalledOnce();
    expect(result.current.alert).toBeNull();
  });
});
